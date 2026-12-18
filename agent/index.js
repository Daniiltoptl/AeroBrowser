const { request } = require('./client')
const { randomUUID } = require('node:crypto')
const { setTimeout: wait } = require('node:timers/promises')
const { safe } = require('../navigation')
const { parse } = require('./protocol')
const pageOperation = require('./page')
function evaluate(wc, fn, input) {
  return wc.executeJavaScriptInIsolatedWorld(413, [
    { code: '(' + fn.toString() + ')(' + JSON.stringify(input) + ')' },
  ])
}

function createAgent(current, send) {
  const dialog = []
  let job, recording
  const report = (message, state = 'idle', extra = {}) =>
    send('agent', { message, state, ...extra })
  function stop(message = 'Остановлено.', reply = false) {
    recording?.kill()
    job?.controller.abort()
    if (job || recording || message !== 'Остановлено.')
      report(message, 'idle', { reply })
    recording = null
    job = null
  }
  let revision = 0
  async function exchange(route, data, signal) {
    const id = ++revision
    const response = await request(route, data, signal)
    if (response.usage && id === revision) send('usage', response.usage)
    if (response.status === 429)
      throw Error('Не хватает лимита. Он восстановится постепенно.')
    if (response.status === 409)
      throw Error('Сейчас много задач. Повтори чуть позже.')
    if (response.status !== 200)
      throw Error('Чат временно недоступен. Попробуй ещё раз.')
    return response
  }
  function check(task) {
    if (task !== job) throw Error('Остановлено')
    if (!task.site) return
    if (
      current() !== task.tab ||
      task.wc.isDestroyed() ||
      task.tab.view?.webContents !== task.wc ||
      !safe(task.wc.getURL()) ||
      new URL(task.wc.getURL()).origin !== task.site ||
      task.tab.error
    )
      throw Error('Открытый сайт изменился. Задача остановлена.')
  }
  async function run(task, fn, args) {
    check(task)
    const wc = task.wc
    const result = await evaluate(wc, fn, args)
    check(task)
    if (!result || result.error)
      throw Error(result?.error || 'Страница не ответила.')
    return result
  }
  async function step(task) {
    check(task)
    if (task.history.length >= 8)
      return stop(
        'Выполнено восемь шагов. Проверьте страницу перед продолжением.',
      )
    const nonce = randomUUID()
    const context = task.site
      ? await run(task, pageOperation, {
          op: 'read',
          nonce,
          readText: true,
        })
      : { items: [], snippets: [] }
    report('Думаю…', 'busy')
    const { result } = await exchange(
      '/chat',
      {
        goal: task.goal,
        nonce,
        context,
        history: task.history,
        chat: !task.site,
        dialog: task.site ? [] : dialog,
      },
      AbortSignal.any([task.controller.signal, AbortSignal.timeout(185000)]),
    )
    check(task)
    const action =
      typeof result === 'string' ? parse(result, nonce, context.items) : null
    if (!action) throw Error('Не удалось проверить ответ модели.')
    if (action.op === 'done') {
      if (!task.site) {
        dialog.push({
          question: task.goal.slice(0, 600),
          answer: action.text.slice(0, 900),
        })
        if (dialog.length > 4) dialog.shift()
      }
      return stop(action.text, true)
    }
    if (!task.site) throw Error('Для действий выбери вкладку.')
    task.action = { ...action, nonce }
    if (action.op === 'scroll') return perform(task)
    const summary =
      action.op === 'type'
        ? 'Ввести «' + action.text + '» в поле «' + action.label + '»'
        : action.op === 'click'
          ? 'Нажать «' + action.label + '»'
          : 'Запустить поиск «' + action.label + '»'
    report(summary, 'confirm', { turn: nonce })
    return
  }

  async function perform(task) {
    check(task)
    const action = task.action
    task.action = null
    report('Выполняю шаг…', 'busy')
    if (action.op !== 'scroll') {
      await run(task, pageOperation, { ...action, op: 'preview' })
      await wait(290)
    }
    await run(task, pageOperation, action)
    if (action.op === 'type') task.tab.edited = true
    task.history.push({
      op: action.op,
      label: action.label,
      direction: action.direction,
    })
    await wait(750)
    for (let i = 0; i < 30 && task.tab.loading; i++) {
      check(task)
      await wait(250)
    }
    if (task.tab.loading) throw Error('Дождитесь загрузки и повторите задачу.')
    return step(task)
  }
  function handle(cmd, data) {
    if (cmd === 'agent-stop') return stop()
    if (cmd === 'agent-usage' && !job)
      return exchange('/usage', {}, AbortSignal.timeout(8000)).catch(() => {})
    if (cmd === 'agent-new') {
      stop()
      dialog.length = 0
      return
    }
    if (cmd === 'agent-voice') {
      if (job || recording) return
      const mic = require('./voice')((text, error) => {
        if (recording !== mic) return
        recording = null
        report(error || 'Проверьте текст перед отправкой.', 'idle', {
          dictation: text,
        })
      })
      recording = mic
      return
    }
    if (cmd === 'agent-run') {
      if (job || recording) return
      const tab = current(),
        wc = tab.view?.webContents
      const site = data.site
      if (
        site &&
        (!wc ||
          tab.loading ||
          !safe(wc.getURL()) ||
          site !== new URL(wc.getURL()).origin ||
          tab.id !== data.tab)
      )
        return stop('Дождись загрузки и выбери вкладку.')
      if (!data.goal.trim()) return stop('Напиши сообщение.')
      job = {
        tab,
        wc,
        site,
        controller: new AbortController(),
        goal: data.goal.slice(0, 2000),
        history: [],
      }
    } else if (
      cmd !== 'agent-confirm' ||
      !job?.action ||
      data !== job.action.nonce
    )
      return
    const task = job
    const work = cmd === 'agent-confirm' ? perform(task) : step(task)
    work.catch((err) => {
      if (task === job)
        stop(
          /^[А-ЯЁ]/.test(err.message)
            ? err.message
            : 'Не удалось подключиться. Попробуй ещё раз.',
        )
    })
  }
  return {
    handle,
    stop,
    shutdown() {
      stop()
      dialog.length = 0
    },
  }
}
module.exports = createAgent

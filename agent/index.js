const { session } = require('electron')
const { randomUUID } = require('node:crypto')
const { setTimeout: wait } = require('node:timers/promises')
const { safe } = require('../navigation')
const { parse } = require('./protocol')
const pageOperation = require('./page')
const { baseURL, post } = require('./relay')

// Cookies normally span all ports on a host. Bind each token to one relay origin.
const deviceName = (base) =>
  'aero-device-' + Buffer.from(base).toString('base64url')
function evaluate(wc, fn, input) {
  return wc.executeJavaScriptInIsolatedWorld(413, [
    { code: '(' + fn.toString() + ')(' + JSON.stringify(input) + ')' },
  ])
}

function createAgent(current, send) {
  const host = require('./host')(send)
  const storage = session.fromPartition('persist:aero-devices').cookies
  let job, recording, pairing
  const report = (message, state = 'idle', extra = {}) =>
    send('agent', { message, state, ...extra })
  function stop(message = 'Задача остановлена.') {
    pairing?.abort()
    pairing = null
    recording?.kill()
    job?.controller.abort()
    if (job || recording || message !== 'Задача остановлена.') report(message)
    recording = null
    job = null
  }
  async function pair(url) {
    const base = baseURL(url)
    const code = new URL(url).hash.slice(1)
    if (!/^[a-f0-9]{64}$/.test(code))
      throw Error('Вставьте полную ссылку приглашения.')
    if (pairing) return
    const activePair = (pairing = new AbortController())
    let device
    try {
      const response = await post(
        base,
        '/pair',
        { code },
        null,
        AbortSignal.any([activePair.signal, AbortSignal.timeout(10000)]),
      )
      if (activePair !== pairing) return
      device = response.session
    } finally {
      if (activePair === pairing) pairing = null
    }
    if (!/^[a-f0-9]{64}$/.test(device)) throw Error('Неверный ответ сервера.')
    await storage.set({
      url: base,
      name: deviceName(base),
      value: device,
      httpOnly: true,
      secure: base.startsWith('https:'),
      expirationDate: Date.now() / 1000 + 30 * 86400,
    })
    await storage.flushStore()
    report('Устройство подключено.', 'idle', { connected: base })
  }
  function check(task) {
    if (task !== job) throw Error('Остановлено')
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
    const context = await run(task, pageOperation, {
      op: 'read',
      nonce,
      readText: task.readText,
    })
    const n = task.history.length + 1
    report('Шаг ' + n + ' · Жду ответ в чате…', 'busy')
    const [device] = await storage.get({
      url: task.base,
      name: deviceName(task.base),
    })
    check(task)
    if (!device) throw Error('Подключите устройство по ссылке приглашения.')
    const { result } = await post(
      task.base,
      '/step',
      { goal: task.goal, nonce, context, history: task.history },
      device.value,
      task.controller.signal,
    )
    check(task)
    const action =
      typeof result === 'string' ? parse(result, nonce, context.items) : null
    if (!action) throw Error('Не удалось проверить ответ модели.')
    if (action.op === 'done') return stop(action.text)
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
    if (cmd.startsWith('host-')) return host.handle(cmd, data)
    if (cmd === 'agent-pair')
      return pair(data).catch((e) =>
        report(
          /^[А-ЯЁ]/.test(e.message)
            ? e.message
            : 'Некорректная ссылка приглашения.',
        ),
      )
    if (cmd === 'agent-disconnect') {
      stop()
      if (safe(data)) storage.remove(data, deviceName(data)).catch(() => {})
      return report('Устройство отключено.', 'idle', { connected: '' })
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
      if (!wc || tab.loading || !safe(wc.getURL()))
        return stop('Сначала откройте сайт и дождитесь его загрузки.')
      if (!safe(data.url)) return stop('Подключите сервер по приглашению.')
      const site = new URL(wc.getURL()).origin
      if (site !== data.site || site === data.url || !data.goal.trim())
        return stop('Укажите задачу на отдельном сайте.')
      job = {
        tab,
        wc,
        site,
        base: data.url,
        controller: new AbortController(),
        goal: data.goal.slice(0, 2000),
        readText: data.readText === true,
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
            : 'Страница или чат недоступны. Задача остановлена.',
        )
    })
  }
  return {
    handle,
    stop,
    shutdown() {
      stop()
      host.close()
    },
  }
}
module.exports = createAgent

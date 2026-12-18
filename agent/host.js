const { app, BrowserWindow, WebContentsView, session } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const { setTimeout: wait } = require('node:timers/promises')
const { safe } = require('../navigation')
const { prompt, parse } = require('./protocol')
const chatOperation = require('./chat')
const { listen, baseURL } = require('./relay')

function host(send, owner = null) {
  let chat,
    origin,
    relay,
    entry,
    starting = false
  const file = path.join(app.getPath('userData'), 'aero-devices.json')
  let watching = false,
    poll,
    showLink = false,
    last = '',
    inviteTimer
  function layout() {
    if (!owner || owner.isDestroyed() || !chat) return
    const [width, height] = owner.getContentSize()
    const y = showLink ? 142 : 84
    chat.setBounds({ x: 0, y, width, height: Math.max(0, height - y) })
  }
  owner?.on('resize', layout)
  function report(message, extra = {}) {
    last = message
    showLink = !!extra.invite
    clearTimeout(inviteTimer)
    if (showLink && owner)
      inviteTimer = setTimeout(() => report('Срок приглашения истёк.'), 600000)
    layout()
    send('host', { message, online: Boolean(relay), ...extra })
  }
  function stopWatching() {
    clearTimeout(poll)
    watching = false
  }
  function close() {
    stopWatching()
    clearTimeout(inviteTimer)
    relay?.close()
    relay = null
    const old = chat
    chat = null
    if (old) {
      if (owner) {
        owner.contentView.removeChildView(old)
        old.webContents.close()
      } else old.destroy()
    }
  }
  async function inspect(wc, op) {
    return wc.executeJavaScriptInIsolatedWorld(414, [
      {
        code:
          '(' +
          chatOperation.toString() +
          ')(' +
          JSON.stringify({ op, origin }) +
          ')',
      },
    ])
  }
  function watch() {
    if (!owner || !chat || relay || watching) return
    const wc = chat.webContents
    watching = true
    let attempts = 0
    const tick = async () => {
      if (!watching || chat?.webContents !== wc || wc.isDestroyed()) return
      try {
        const url = wc.getURL()
        const state =
          !safe(url) ||
          new URL(url).origin !== origin ||
          wc.isLoadingMainFrame()
            ? { reason: 'login' }
            : await inspect(wc, attempts < 2 ? 'prepare' : 'ready')
        if (!watching || chat?.webContents !== wc) return
        if (state?.ok) {
          stopWatching()
          await handle('host-start', 'http://127.0.0.1:47821')
          return
        }
        if (state?.reason === 'selecting') attempts++
        const message =
          state?.error ||
          {
            draft: 'В чате есть черновик. Сохраните его перед подключением.',
            model:
              'В чате не видна Ember 1.1. Проверьте список моделей и доступ по тарифу.',
            selecting: 'Проверяю выбранную модель…',
          }[state?.reason] ||
          'Войдите в аккаунт в окне ниже. Aero проверит доступность модели.'
        if (message !== last) report(message)
      } catch (e) {
        if (!watching) {
          if (chat?.webContents === wc)
            report(
              /^[А-ЯЁ]/.test(e.message)
                ? e.message
                : 'Сервер не запустился. Откройте новый чат.',
            )
          return
        }
      }
      if (watching && chat?.webContents === wc) poll = setTimeout(tick, 1600)
    }
    poll = setTimeout(tick, 400)
  }
  async function answer({ goal, nonce, context, history }, signal) {
    const wc = chat?.webContents
    function check() {
      if (
        signal.aborted ||
        !wc ||
        wc.isDestroyed() ||
        !safe(wc.getURL()) ||
        new URL(wc.getURL()).origin !== origin
      )
        throw Error('Проверьте вход на сервере.')
    }
    async function use(op, text) {
      check()
      const input = { op, text, turn: nonce, origin }
      const result = await wc.executeJavaScriptInIsolatedWorld(414, [
        {
          code:
            '(' + chatOperation.toString() + ')(' + JSON.stringify(input) + ')',
        },
      ])
      check()
      if (result?.error) throw Error(result.error)
      return result
    }
    // Each step uses a fresh, empty conversation. Never read another user's thread.
    check()
    await wc.loadURL(entry)
    for (let i = 0; i < 20; i++) {
      await wait(350)
      const ready = await use(i < 2 ? 'prepare' : 'ready')
      if (ready.ok) break
      if (i === 19)
        throw Error(
          'Не найден пустой чат с выбранной моделью. Проверьте окно сервера.',
        )
    }
    await use('send', prompt(goal, nonce, context, history))
    const until = Date.now() + 85000
    while (Date.now() < until) {
      await wait(600)
      const { line } = await use('read')
      if (line && parse(line, nonce, context.items)) return line
    }
    throw Error('Нет подходящего ответа. Проверьте окно чата на сервере.')
  }
  async function handle(cmd, data) {
    if (cmd === 'host-hide' && owner)
      return report('Доступ только по приглашению.')
    if (cmd === 'host-reset' && owner && chat) {
      stopWatching()
      relay?.close()
      relay = null
      report('Открываю новый чат…')
      await chat.webContents.loadURL(entry)
      watch()
      return
    }
    if (cmd === 'host-status')
      return report(relay ? 'Сервер включён.' : 'Сервер выключен.')
    if (cmd === 'host-stop') {
      close()
      return report('Сервер остановлен.')
    }
    if (cmd === 'host-revoke') {
      if (owner) {
        stopWatching()
        relay?.close()
        relay = null
      } else close()
      fs.writeFileSync(file, '{}', { mode: 0o600 })
      return report('Доступ всех устройств отозван.')
    }
    if (cmd === 'host-open') {
      if (chat) {
        if (data !== entry)
          throw Error('Закройте предыдущее окно чата перед сменой адреса.')
        if (owner) owner.show()
        else chat.show()
        return
      }
      if (
        !safe(data) ||
        !(
          data.startsWith('https://') ||
          /^http:\/\/127\.0\.0\.1:\d+\//.test(data)
        )
      )
        throw Error('Нужен HTTPS-адрес страницы нового чата.')
      const url = new URL(data)
      url.search = ''
      url.hash = ''
      entry = url.href
      origin = url.origin
      const partition = 'persist:assistant-chat'
      const ses = session.fromPartition(partition)
      if (!ses.listenerCount('will-download'))
        ses.on('will-download', (event) => event.preventDefault())
      ses.setPermissionRequestHandler((_, __, cb) => cb(false))
      ses.setPermissionCheckHandler(() => false)
      const webPreferences = {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        partition,
      }
      if (owner) {
        chat = new WebContentsView({ webPreferences })
        owner.contentView.addChildView(chat)
        layout()
      } else
        chat = new BrowserWindow({
          width: 980,
          height: 780,
          autoHideMenuBar: true,
          title: origin,
          webPreferences,
        })
      const wc = chat.webContents
      const trustedNavigation = (url) =>
        safe(url) && new URL(url).protocol === new URL(entry).protocol
      const preventUnsafe = (e, url) => {
        if (!trustedNavigation(url)) e.preventDefault()
      }
      const caption = owner || chat
      const title = (url) => {
        if (!caption.isDestroyed() && trustedNavigation(url)) {
          const current = new URL(url).origin
          caption.setTitle('Aero Agent · ' + current)
          if (owner) send('origin', current)
        }
      }
      wc.on('will-navigate', preventUnsafe)
      wc.on('will-redirect', preventUnsafe)
      wc.on('page-title-updated', (e) => e.preventDefault())
      let status = 0
      wc.on('did-navigate', (_, url, code) => {
        status = code
        title(url)
      })
      wc.setWindowOpenHandler(({ url }) => {
        if (
          !owner ||
          relay ||
          !trustedNavigation(url) ||
          !/^https:\/\//.test(url) ||
          !/(^|\.)(muse\.ai|meta\.ai|meta\.com|facebook\.com|accounts\.google\.com|appleid\.apple\.com)$/.test(
            new URL(url).hostname,
          )
        )
          return { action: 'deny' }
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            parent: owner,
            autoHideMenuBar: true,
            title: new URL(url).origin,
            webPreferences,
          },
        }
      })
      wc.on('did-create-window', (popup) => {
        popup.on('page-title-updated', (e) => e.preventDefault())
        popup.webContents.on('did-navigate', (_, url) => {
          if (trustedNavigation(url)) popup.setTitle(new URL(url).origin)
        })
        popup.webContents.on('will-navigate', preventUnsafe)
        popup.webContents.on('will-redirect', preventUnsafe)
        popup.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
      })
      wc.on('destroyed', () => {
        if (chat?.webContents !== wc) return
        stopWatching()
        chat = null
        relay?.close()
        relay = null
        report('Окно чата закрыто. Сервер остановлен.')
      })
      await wc.loadURL(entry)
      if (chat?.webContents !== wc) return
      if (owner && status === 404) await wc.loadURL(origin + '/')
      if (owner && (status < 200 || status >= 400)) {
        report(
          'Сайт пока не открыл чат. Проверьте сообщение в окне ниже и нажмите «Новый чат».',
        )
        watch()
        return false
      }
      if (owner) {
        report(
          'Войдите в аккаунт в окне ниже. Aero проверит доступность модели.',
        )
        watch()
      } else report('Выберите модель в пустом чате и оставьте окно открытым.')
      return true
    }
    if ((cmd === 'host-invite' || cmd === 'host-start') && !starting) {
      if (!chat) throw Error('Сначала откройте окно чата.')
      const base = baseURL(data)
      starting = true
      try {
        if (!relay) {
          const wc = chat.webContents
          const result = await inspect(wc, 'ready')
          if (!result?.ok)
            throw Error(
              result?.error ||
                'Откройте пустой чат с выбранной Muse Ember 1.1. Проверьте название модели и поле ввода.',
            )
          if (chat?.webContents !== wc) return
          const saved = fs.existsSync(file)
            ? JSON.parse(fs.readFileSync(file, 'utf8'))
            : {}
          const devices = saved.entry === entry ? saved.devices : {}
          for (const key in devices)
            if (devices[key] < Date.now()) delete devices[key]
          const server = await listen({
            devices,
            save: (v) =>
              fs.writeFileSync(file, JSON.stringify({ entry, devices: v }), {
                mode: 0o600,
              }),
            answer,
          })
          if (chat?.webContents !== wc) {
            server.close()
            return
          }
          relay = server
        }
        if (cmd === 'host-start')
          return report(
            'Модель выбрана. Подключайте только доверенные устройства.',
          )
        report(
          'Одноразовая ссылка действует 10 минут. Устройство получит доступ на 30 дней.',
          { invite: base + '/#' + relay.invite() },
        )
      } finally {
        starting = false
      }
    }
  }
  return {
    close,
    handle: (cmd, data) =>
      handle(cmd, data).catch((e) =>
        report(
          /^[А-ЯЁ]/.test(e.message)
            ? e.message
            : 'Не удалось открыть чат или запустить сервер.',
        ),
      ),
  }
}
module.exports = host

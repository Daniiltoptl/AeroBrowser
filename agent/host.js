const { app, BrowserWindow, WebContentsView, session } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const { setTimeout: wait } = require('node:timers/promises')
const { safe } = require('../navigation')
const { prompt, parse } = require('./protocol')
const chatOperation = require('./chat')
const { listen, baseURL } = require('./relay')

function host(send, owner = null, probe = null) {
  const service = owner && !probe && process.env.AERO_PUBLIC === '1'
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
    probe?.cancel()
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
    let reopened = false,
      emptySince = 0
    const tick = async () => {
      if (!watching || chat?.webContents !== wc || wc.isDestroyed()) return
      try {
        const url = wc.getURL()
        const state =
          !safe(url) ||
          new URL(url).origin !== origin ||
          wc.isLoadingMainFrame()
            ? { reason: 'login' }
            : await inspect(wc, 'ready')
        if (!watching || chat?.webContents !== wc) return
        probe?.state(state?.ok ? 'ready' : state?.reason)
        if (!state?.ok) emptySince = 0
        // A successful sign-in can redirect to the inbox. Retry once, never loop.
        if (
          state?.reason === 'history' &&
          !reopened &&
          entry === 'https://muse.ai/thread/new'
        ) {
          reopened = true
          report('После входа открылся предыдущий диалог. Открываю новый чат…')
          const guard = await inspect(wc, 'guard')
          if (guard?.ok && watching && chat?.webContents === wc)
            await wc.loadURL(entry)
        } else if (state?.ok) {
          if (emptySince) {
            stopWatching()
            await handle('host-start', 'http://127.0.0.1:47821')
            return
          }
          emptySince = Date.now()
          report('Проверяю поле нового чата…')
        } else {
          const message =
            state?.error ||
            'Войдите в аккаунт в окне ниже. После входа Aero подключится автоматически.'
          if (message !== last) report(message)
        }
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
  async function answer(
    { goal, nonce, context, history, dialog, chat: textOnly, files = [] },
    signal,
  ) {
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
      const input = {
        op,
        text,
        turn: nonce,
        origin,
        uploads:
          op === 'send' ? files.filter((f) => f.type !== 'text/plain') : [],
      }
      const result = await wc.executeJavaScriptInIsolatedWorld(414, [
        {
          code:
            '(' + chatOperation.toString() + ')(' + JSON.stringify(input) + ')',
        },
      ])
      check()
      if (result?.error)
        throw Object.assign(Error(result.error), {
          code: result.attachment ? 'ATTACHMENT' : undefined,
        })
      return result
    }
    // Do not navigate away from an unsent draft, even between two steps.
    check()
    probe?.state('ready')
    await use('guard')
    await wc.loadURL(entry)
    let consecutive = 0
    for (let i = 0; i < 64; i++) {
      await wait(200)
      check()
      const ready = await inspect(wc, 'ready')
      check()
      if (ready?.reason === 'draft') throw Error(ready.error)
      if (ready?.ok) consecutive++
      else consecutive = 0
      if (consecutive >= 3) break
      if (i === 63)
        throw Error(
          ready?.error || 'Не найден пустой чат. Проверьте окно сервера.',
        )
    }
    probe?.state('send')
    await use(
      'send',
      prompt(goal, nonce, context, history, dialog, textOnly, files),
    )
    probe?.state('reply')
    const until = Date.now() + 85000
    while (Date.now() < until) {
      await wait(320)
      const { line } = await use('read')
      if (line && parse(line, nonce, context.items)) return line
    }
    throw Error('Нет подходящего ответа. Проверьте окно чата на сервере.')
  }
  async function handle(cmd, data) {
    if (service && ['host-invite', 'host-hide', 'host-revoke'].includes(cmd))
      return
    if (cmd === 'host-hide' && owner)
      return report('Доступ только по приглашению.')
    if (cmd === 'host-reset' && owner && chat) {
      const wc = chat.webContents
      if (safe(wc.getURL()) && new URL(wc.getURL()).origin === origin) {
        const current = await inspect(wc, 'guard')
        if (current?.reason === 'draft') return report(current.error)
      }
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
          'Войдите в аккаунт в окне ниже. После входа Aero подключится автоматически.',
        )
        watch()
      } else report('Откройте новый чат и оставьте окно открытым.')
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
              result?.error || 'Откройте пустой чат и проверьте поле ввода.',
            )
          if (chat?.webContents !== wc) return
          if (service) {
            const server = await require('./service').serve({
              directory: path.join(
                app.getPath('home'),
                '.config',
                'aero-service',
              ),
              answer,
            })
            if (chat?.webContents !== wc) return server.close()
            relay = server
            return report('Готов к работе.', { service: true })
          }
          const saved =
            !probe && fs.existsSync(file)
              ? JSON.parse(fs.readFileSync(file, 'utf8'))
              : {}
          const devices = saved.entry === entry ? saved.devices : {}
          for (const key in devices)
            if (devices[key] < Date.now()) delete devices[key]
          const server = await listen({
            devices,
            save: probe
              ? () => {}
              : (v) =>
                  fs.writeFileSync(
                    file,
                    JSON.stringify({ entry, devices: v }),
                    {
                      mode: 0o600,
                    },
                  ),
            answer,
          })
          if (chat?.webContents !== wc) {
            server.close()
            return
          }
          relay = server
          if (probe) return probe.run(server)
        }
        if (cmd === 'host-start')
          return report(
            'Модель выбирает сервис. Подключайте только доверенные устройства.',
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

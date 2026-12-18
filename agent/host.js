const { app, BrowserWindow, session } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const { setTimeout: wait } = require('node:timers/promises')
const { safe } = require('../navigation')
const { prompt, parse } = require('./protocol')
const chatOperation = require('./chat')
const { listen, baseURL } = require('./relay')

function host(send) {
  let chat,
    origin,
    relay,
    entry,
    starting = false
  const file = path.join(app.getPath('userData'), 'aero-devices.json')
  const report = (message, extra = {}) =>
    send('host', { message, online: Boolean(relay), ...extra })
  function close() {
    relay?.close()
    relay = null
    chat?.destroy()
    chat = null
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
      const ready = await use('ready')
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
    if (cmd === 'host-status')
      return report(relay ? 'Сервер включён.' : 'Сервер выключен.')
    if (cmd === 'host-stop') {
      close()
      return report('Сервер остановлен.')
    }
    if (cmd === 'host-revoke') {
      close()
      fs.writeFileSync(file, '{}', { mode: 0o600 })
      return report('Доступ всех устройств отозван.')
    }
    if (cmd === 'host-open') {
      if (chat) {
        if (data !== entry)
          throw Error('Закройте предыдущее окно чата перед сменой адреса.')
        chat.show()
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
      chat = new BrowserWindow({
        width: 980,
        height: 780,
        autoHideMenuBar: true,
        title: origin,
        webPreferences: {
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          partition,
        },
      })
      const wc = chat.webContents
      wc.setWindowOpenHandler(() => ({ action: 'deny' }))
      wc.on('will-navigate', (e, url) => {
        if (!safe(url) || new URL(url).protocol !== new URL(entry).protocol)
          e.preventDefault()
      })
      chat.on('page-title-updated', (e) => e.preventDefault())
      wc.on('did-navigate', (_, url) => {
        if (chat && safe(url)) chat.setTitle('Aero · ' + new URL(url).origin)
      })
      chat.on('closed', () => {
        chat = null
        relay?.close()
        relay = null
        report('Окно чата закрыто. Сервер остановлен.')
      })
      await wc.loadURL(entry)
      report('Выберите модель в пустом чате и оставьте окно открытым.')
    }
    if (cmd === 'host-invite' && !starting) {
      if (!chat) throw Error('Сначала откройте окно чата.')
      const base = baseURL(data)
      starting = true
      try {
        if (!relay) {
          const wc = chat.webContents
          const result = await wc.executeJavaScriptInIsolatedWorld(414, [
            {
              code:
                '(' +
                chatOperation.toString() +
                ')(' +
                JSON.stringify({ op: 'ready', origin }) +
                ')',
            },
          ])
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

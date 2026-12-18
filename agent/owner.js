// Dedicated local owner window. The chat never receives the shell preload.
const { app, BrowserWindow, ipcMain } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const host = require('./host')

module.exports = function openOwner() {
  if (!app.requestSingleInstanceLock()) {
    app.quit()
    return
  }
  const win = new BrowserWindow({
    width: 1180,
    height: 785,
    minWidth: 840,
    minHeight: 550,
    autoHideMenuBar: true,
    title: 'Aero Agent',
    backgroundColor: '#f5f6ff',
    webPreferences: {
      preload: path.join(__dirname, '../preload.js'),
      sandbox: true,
      nodeIntegration: false,
      contextIsolation: true,
    },
  })
  app.on('second-instance', () => {
    win.show()
    win.focus()
  })
  const send = (type, data) => {
    if (type === 'host' && process.env.AERO_PUBLIC === '1') data.service = true
    if (!win.isDestroyed()) win.webContents.send('update', type, data)
  }
  const probe =
    process.env.AERO_OWNER_PROBE === '1'
      ? require('./probe').probe((status) => {
          fs.writeFileSync(
            path.join(app.getPath('userData'), 'probe-status'),
            status,
            { mode: 0o600 },
          )
          app.quit()
        })
      : null
  const relay = host(send, win, probe)
  const base = 'http://127.0.0.1:47821'
  const entry = 'https://muse.ai/thread/new'
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  ipcMain.on('command', (event, cmd) => {
    if (
      probe ||
      win.isDestroyed() ||
      event.sender !== win.webContents ||
      event.senderFrame !== win.webContents.mainFrame
    )
      return
    if (cmd === 'host-invite') relay.handle(cmd, base)
    if (cmd === 'host-hide') relay.handle(cmd)
    if (cmd === 'host-reset') relay.handle(cmd)
    if (cmd === 'host-revoke') relay.handle(cmd)
  })
  const signal = path.join(app.getPath('userData'), 'window-ready')
  win.on('close', () => {
    if (process.env.AERO_OWNER_SIGNAL === '1')
      fs.rmSync(signal, { force: true })
    relay.close()
  })
  win.loadFile(path.join(__dirname, '../ui/owner.html')).then(async () => {
    send('host', { message: 'Открываю страницу входа…' })
    const loaded = await relay.handle('host-open', entry)
    // Fixed readiness signal only. No URL, account details or page content.
    if (
      loaded === true &&
      process.env.AERO_OWNER_SIGNAL === '1' &&
      !win.isDestroyed()
    )
      fs.writeFileSync(signal, String(process.pid), { mode: 0o600 })
  })
  return win
}

const {
  app,
  BrowserWindow,
  WebContentsView,
  Menu,
  ipcMain,
  session,
  shell,
  clipboard,
} = require('electron')
const path = require('node:path')
const { safe, resolve, canSleep } = require('./navigation')

app.enableSandbox()
let agent,
  win,
  active,
  seq = 0,
  delay = 15,
  keep = 0,
  fast = false,
  spare,
  warmTimer,
  panel = false,
  rail = true
const tabs = [],
  closed = [],
  downloads = []
const prefs = { sandbox: true, contextIsolation: true, nodeIntegration: false }
const send = (type, value) => {
  if (win && !win.isDestroyed()) win.webContents.send('update', type, value)
}
const contents = (t) => t?.view?.webContents
let pending = false
function sync() {
  if (pending) return
  pending = true
  setImmediate(() => {
    pending = false
    if (!win.isDestroyed()) sendState()
  })
}
function sendState() {
  const h = contents(active)?.navigationHistory
  send('tabs', {
    items: tabs.map(({ id, title, url, loading, error, audible, view }) => ({
      id,
      title,
      url,
      loading,
      error,
      audible,
      asleep: !!url && !view,
    })),
    active: active.id,
    back: !!h?.canGoBack(),
    forward: !!h?.canGoForward(),
  })
}
function layout() {
  if (!active?.view) return
  const [width, height] = win.getContentSize()
  const x = rail ? 62 : 8
  active.view.setBounds({
    x,
    y: 96,
    width: width - x - 8 - (panel ? 344 : 0),
    height: height - 104,
  })
  active.view.setVisible(!active.error)
}
function release(tab) {
  if (!tab.view) return
  const view = tab.view
  tab.view = null
  win.contentView.removeChildView(view)
  view.webContents.close()
}
function sleep() {
  if (!delay) return
  const recent = keep
    ? tabs
        .filter((t) => t !== active && t.view)
        .sort((a, b) => b.last - a.last)
        .slice(0, keep)
    : []
  let changed = false
  for (const t of tabs) {
    if (
      !recent.includes(t) &&
      canSleep(t, active, delay, Date.now()) &&
      !contents(t).isCurrentlyAudible()
    ) {
      release(t)
      changed = true
    }
  }
  if (changed) sync()
}
function select(tab) {
  if (!tab) return
  if (active && active !== tab) {
    agent?.stop()
    active.last = Date.now()
    active.view?.setVisible(false)
  }
  active = tab
  if (tab.url && !tab.view) navigate(tab, tab.url)
  layout()
  if (tab.view && !tab.error) contents(tab).focus()
  else win.webContents.focus()
  sync()
}
function create(url = '') {
  const tab = { id: ++seq, url, title: 'Новая вкладка' }
  tabs.push(tab)
  select(tab)
}
function closeTab(tab) {
  if (!tab) return
  const i = tabs.indexOf(tab)
  if (tab.url) {
    closed.unshift(tab.url)
    closed.length = Math.min(20, closed.length)
  }
  if (tab === active) agent.stop()
  release(tab)
  tabs.splice(i, 1)
  if (!tabs.length) create()
  else if (active === tab) select(tabs[i] || tabs[i - 1])
  else sync()
}

function keys(wc, tab) {
  wc.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return
    const mod = input.control || input.meta
    const key = input.key.toLowerCase()
    const cmd = mod
      ? {
          t: input.shift ? 'restore' : 'new',
          w: 'close',
          l: 'address',
          r: 'reload',
          h: 'history',
          j: 'downloads',
          d: 'bookmark',
          tab: input.shift ? 'prev' : 'next',
          '=': 'in',
          '+': 'in',
          '-': 'out',
          0: 'reset',
        }[key]
      : { f5: 'reload', escape: 'escape' }[key]
    if (cmd) {
      event.preventDefault()
      if (cmd === 'escape' && wc !== win.webContents && !panel) return
      if (
        ['address', 'history', 'downloads', 'bookmark', 'escape'].includes(cmd)
      ) {
        if (cmd !== 'bookmark') win.webContents.focus()
        send('key', cmd)
      } else command(cmd)
    } else if (
      tab &&
      (key.length === 1 || key === 'backspace' || key === 'delete')
    )
      tab.edited = true
  })
}
function makeView() {
  return new WebContentsView({
    webPreferences: { ...prefs, partition: 'persist:sites' },
  })
}
// Keep at most one spare native view, without loading any site or creating a history entry.
function prepareView() {
  clearTimeout(warmTimer)
  if (!fast) {
    spare?.webContents.close()
    spare = null
    return
  }
  if (!spare)
    warmTimer = setTimeout(() => {
      if (fast && !win.isDestroyed() && !spare) {
        spare = makeView()
        spare.setVisible(false)
      }
    }, 350)
}
function attach(tab) {
  const view = spare || makeView()
  spare = null
  prepareView()
  tab.view = view
  const wc = view.webContents
  win.contentView.addChildView(view)
  view.setBorderRadius(12)
  keys(wc, tab)
  wc.setWindowOpenHandler(({ url, disposition }) => {
    if (
      safe(url) &&
      tab === active &&
      ['foreground-tab', 'background-tab', 'new-window'].includes(disposition)
    )
      create(url)
    return { action: 'deny' }
  })
  wc.on('did-start-navigation', (e, url, _, main) => {
    if (
      main &&
      tab === active &&
      safe(tab.url) &&
      (!safe(url) || new URL(url).origin !== new URL(tab.url).origin)
    )
      agent.stop()
  })
  wc.on('will-navigate', (e, url) => {
    if (!safe(url)) e.preventDefault()
  })
  wc.on('will-redirect', (e, url, _, main) => {
    if (main && !safe(url)) e.preventDefault()
  })
  wc.on('context-menu', (_, p) => {
    const menu = []
    if (safe(p.linkURL))
      menu.push(
        { label: 'Открыть в новой вкладке', click: () => create(p.linkURL) },
        {
          label: 'Копировать ссылку',
          click: () => clipboard.writeText(p.linkURL),
        },
      )
    if (p.selectionText)
      menu.push({ label: 'Копировать', click: () => wc.copy() })
    if (p.isEditable)
      menu.push({
        label: 'Вставить',
        click: () => {
          tab.edited = true
          wc.paste()
        },
      })
    menu.push({ label: 'Обновить', click: () => wc.reload() })
    Menu.buildFromTemplate(menu).popup({ window: win })
  })
  const on = (name, fn) =>
    wc.on(name, (...args) => {
      if (tab.view !== view) return
      fn(...args)
      sync()
    })
  on('did-start-loading', () => {
    tab.loading = true
  })
  on('did-stop-loading', () => {
    tab.loading = false
    if (!tab.error && safe(wc.getURL())) tab.url = wc.getURL()
  })
  on('audio-state-changed', (e) => {
    tab.audible = e.audible
  })
  on('page-title-updated', (_, title) => {
    tab.title = title.slice(0, 200)
  })
  on('did-navigate', (_, url) => {
    if (!safe(url)) return
    Object.assign(tab, {
      url,
      title: new URL(url).hostname,
      edited: false,
      error: '',
    })
    if (tab === active) layout()
  })
  on('did-navigate-in-page', (_, url, main) => {
    if (main && safe(url)) tab.url = url
  })
  on('did-finish-load', () => {
    if (!tab.error && safe(wc.getURL()))
      send('visit', { url: tab.url, title: tab.title })
  })
  function fail(message) {
    tab.error = message
    tab.loading = false
    view.setVisible(false)
  }
  on('did-fail-load', (_, code, message, url, main) => {
    if (main && code !== -3) {
      if (safe(url)) tab.url = url
      fail(message)
    }
  })
  on('render-process-gone', () => fail('Процесс страницы остановлен'))
}
function navigate(tab, url) {
  if (!safe(url)) return
  if (!tab.view) attach(tab)
  Object.assign(tab, {
    url,
    title: new URL(url).hostname,
    error: '',
    loading: true,
  })
  layout()
  contents(tab)
    .loadURL(url)
    .catch(() => {}) // did-fail-load handles the error UI
  contents(tab).focus()
  sync()
}
function command(cmd, v) {
  const wc = contents(active)
  const h = wc?.navigationHistory
  if (cmd.startsWith('agent-')) {
    if (panel === 'agent' || cmd === 'agent-stop') agent.handle(cmd, v)
    return
  }
  const target = tabs.find((t) => t.id === v)
  switch (cmd) {
    case 'go': {
      agent.stop()
      const url = resolve(v.text, v.engine)
      if (url && v.newTab) create(url)
      else if (url) navigate(active, url)
      else send('notice', 'Поддерживаются только адреса HTTP и HTTPS')
      break
    }
    case 'new':
      create()
      break
    case 'restore':
      if (closed.length) create(closed.shift())
      break
    case 'select':
      select(target)
      break
    case 'next':
    case 'prev':
      select(
        tabs[
          (tabs.indexOf(active) + (cmd === 'next' ? 1 : -1) + tabs.length) %
            tabs.length
        ],
      )
      break
    case 'close':
      closeTab(v == null ? active : target)
      break
    case 'back':
      if (h?.canGoBack()) h.goBack()
      break
    case 'forward':
      if (h?.canGoForward()) h.goForward()
      break
    case 'reload':
      if (active.error) navigate(active, active.url)
      else wc?.reload()
      break
    case 'stop':
      wc?.stop()
      if (wc && !safe(wc.getURL())) {
        release(active)
        Object.assign(active, {
          url: '',
          title: 'Новая вкладка',
          loading: false,
          error: '',
        })
        sync()
      }
      break
    case 'home':
      if (active.url) select(tabs.find((t) => !t.url) || null)
      if (active.url) create()
      break
    case 'in':
    case 'out':
    case 'reset':
      if (wc)
        wc.zoomLevel =
          cmd === 'reset'
            ? 0
            : Math.max(-4, Math.min(6, wc.zoomLevel + (cmd === 'in' ? 1 : -1)))
      break
    case 'panel':
      if (v !== 'agent') agent.stop()
      panel = v
      layout()
      win.webContents.focus()
      break
    case 'settings':
      rail = v.rail
      delay = v.delay
      keep = v.keep
      fast = v.fast
      prepareView()
      layout()
      sleep()
      break
    case 'min':
      win.minimize()
      break
    case 'max':
      win.isMaximized() ? win.unmaximize() : win.maximize()
      break
    case 'quit':
      win.close()
      break
    case 'folder': {
      const d = downloads.find((d) => d.id === v)
      if (d?.path) shell.showItemInFolder(d.path)
      break
    }
    case 'ready':
      sync()
      break
  }
}
function onDownload(_, item) {
  const d = { id: ++seq, name: item.getFilename(), state: 'Загрузка' }
  downloads.unshift(d)
  const report = () =>
    send(
      'files',
      downloads.map(({ id, name, state }) => ({ id, name, state })),
    )
  report()
  item.once('done', (_, state) => {
    d.state =
      state === 'completed'
        ? 'Скачано'
        : state === 'cancelled'
          ? 'Отменено'
          : 'Прервано'
    if (state === 'completed') d.path = item.getSavePath()
    report()
  })
}
app.whenReady().then(() => {
  Menu.setApplicationMenu(null)
  if (process.argv.includes('--aero-owner')) {
    win = require('./agent/owner')()
    return
  }
  const sites = session.fromPartition('persist:sites')
  sites.setPermissionRequestHandler((_, __, cb) => cb(false))
  sites.setPermissionCheckHandler(() => false)
  sites.on('will-download', onDownload)
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 850,
    minHeight: 590,
    frame: false,
    icon: path.join(__dirname, 'ui/aero.png'),
    backgroundColor: '#fff9ee',
    title: 'Aero',
    webPreferences: { ...prefs, preload: path.join(__dirname, 'preload.js') },
  })
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  agent = require('./agent')(() => active, send, navigate)
  keys(win.webContents)
  win.on('resize', layout)
  win.on('close', () => {
    agent.shutdown()
    fast = false
    prepareView()
    tabs.forEach(release)
  })
  ipcMain.on('command', (e, cmd, v) => {
    if (
      e.sender === win.webContents &&
      e.senderFrame === win.webContents.mainFrame
    )
      command(cmd, v)
  })
  create()
  win.loadFile(path.join(__dirname, 'ui/index.html'))
  setInterval(sleep, 30000).unref()
})
app.on('window-all-closed', () => app.quit())

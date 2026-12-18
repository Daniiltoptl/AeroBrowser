const $ = (s) => document.querySelector(s)
const { send, listen } = window.aero
const read = (key, fallback) =>
  JSON.parse(localStorage.getItem(key)) ?? fallback
const save = (key, value) => localStorage.setItem(key, JSON.stringify(value))
const defaults = [
  ['YouTube', 'https://www.youtube.com', 'Youtube'],
  ['ВКонтакте', 'https://vk.com', 'Vk'],
  ['Telegram', 'https://web.telegram.org', 'Telegram'],
  ['GitHub', 'https://github.com', 'Github'],
  ['Spotify', 'https://open.spotify.com', 'Spotify'],
  ['Discord', 'https://discord.com/app', 'Discord'],
]
const initial = {
  scene: 'sakura',
  rail: true,
  clock: true,
  speed: true,
  dark: false,
  shade: 12,
  delay: 15,
  accent: '#bba6ff',
  engine: 'Google',
  illustrated: true,
  motion: true,
  date: true,
  seconds: false,
  labels: true,
  hour12: false,
  history: true,
  newTab: false,
  fast: true,
  keep: 0,
  autoTheme: false,
  rotate: false,
}
const cfg = { ...initial, ...read('prefs', {}) }
let section = 'view',
  category = 'Рисунки'
const scheme = matchMedia('(prefers-color-scheme: dark)')
scheme.onchange = () => apply()
let clockTimer

let links = read('links', defaults),
  visits = read('history', []),
  marks = read('marks', []),
  files = []
let page,
  panel = '',
  tabs = [],
  editing,
  toastTimer
const engines = { Google: 'Google', Яндекс: 'Yandex', DuckDuckGo: 'DuckDuckGo' }
const collections = {
  Рисунки: {
    sakura: 'Закат у Фудзи',
    aurora: 'Северное сияние',
    coast: 'У маяка',
    tokyo: 'Ночной Токио',
    SafeLanding: 'В долине',
    Autumn: 'Золотая осень',
    Altai: 'Алтай',
    Volna: 'Прибой',
  },
  Фото: {
    EveningGlow: 'Тихая гавань',
    Path: 'Лесная тропа',
    summer_1am: 'Белые ночи',
    ColdRipple: 'Туман',
    FallenLeaf: 'Клён',
    DarkestHour: 'Синий час',
    BytheWater: 'У воды',
    Kite: 'Воздушный змей',
  },
  Абстракции: {
    PastelHills: 'Пастель',
    Shell: 'Кристалл',
    Honeywave: 'Мёд',
    MilkyWay: 'Млечный путь',
  },
}
const scenes = Object.assign({}, ...Object.values(collections))
if (cfg.rotate) {
  const keys = Object.keys(scenes).filter((key) => key !== cfg.scene)
  cfg.scene = keys[Math.floor(Math.random() * keys.length)]
}
function imagePath(key, preview = false) {
  if (key === 'custom') return custom
  if (preview) return 'walls/thumb/' + key + '.webp'
  return ['sakura', 'aurora'].includes(key)
    ? key + '.png'
    : 'walls/' + key + '.webp'
}
function logo(engine) {
  const img = document.createElement('img')
  img.src = 'icons/' + engines[engine] + '.svg'
  img.alt = ''
  return img
}
function engineOptions(parent) {
  parent.replaceChildren()
  for (const engine of Object.keys(engines)) {
    const option = button(engine, () => {
      cfg.engine = engine
      apply()
      $('#engines').hidden = true
    })
    option.dataset.engine = engine
    option.prepend(logo(engine))
    parent.append(option)
  }
}
let custom = localStorage.getItem('picture')
if (custom) scenes.custom = 'Мой фон'
else if (cfg.scene === 'custom') cfg.scene = 'sakura'
function currentGroup() {
  return (
    Object.keys(collections).find((group) => cfg.scene in collections[group]) ||
    'Рисунки'
  )
}
if (!Object.hasOwn(scenes, cfg.scene)) cfg.scene = 'sakura'
const headings = {
  agent: 'Aero Agent',
  settings: 'Настроить Aero',
  bookmarks: 'Закладки',
  history: 'История',
  downloads: 'Загрузки',
  power: 'Экономия памяти',
  all: 'Все вкладки',
}
function button(text, fn, title = '') {
  const b = document.createElement('button')
  b.type = 'button'
  b.textContent = text
  b.title = title
  b.onclick = fn
  return b
}
function notice(text) {
  $('#toast').textContent = text
  $('#toast').hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => ($('#toast').hidden = true), 2400)
}
function clock() {
  clearTimeout(clockTimer)
  if (!cfg.clock || page?.url) return
  const now = new Date()
  $('time').textContent = now.toLocaleTimeString(
    cfg.hour12 ? 'en-US' : 'ru-RU',
    {
      second: cfg.seconds ? '2-digit' : undefined,
      hour: '2-digit',
      minute: '2-digit',
    },
  )
  const day = now.toLocaleDateString('ru-RU', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
  $('#date').textContent = day[0].toUpperCase() + day.slice(1)
  clockTimer = setTimeout(
    clock,
    (cfg.seconds ? 1010 : 60010 - now.getSeconds() * 1000) -
      now.getMilliseconds(),
  )
}
let requestedImage
async function setWallpaper(key) {
  const source = imagePath(key)
  if (source === requestedImage) return
  requestedImage = source
  const img = new Image()
  img.src = source
  try {
    await img.decode()
  } catch {
    if (requestedImage === source) {
      requestedImage = null
      notice('Не удалось открыть фон')
    }
    return
  }
  if (source !== requestedImage) return
  const home = $('#home')
  home.style.setProperty('--picture', 'url(' + source + ')')
  home.dataset.scene = key
  $('#scene span').textContent = scenes[key]
}
function apply() {
  save('prefs', cfg)
  document.body.classList.toggle(
    'dark',
    cfg.autoTheme ? scheme.matches : cfg.dark,
  )
  document.body.classList.toggle('modern', !cfg.illustrated)
  document.body.classList.toggle('no-motion', !cfg.motion)
  document.body.classList.toggle('long-time', cfg.hour12 || cfg.seconds)
  $('#date').hidden = !cfg.date
  $('#speed').classList.toggle('no-labels', !cfg.labels)
  clock()
  document.body.classList.toggle('thin', !cfg.rail)
  document.body.style.setProperty('--accent', cfg.accent)
  const home = $('#home')
  home.style.setProperty('--shade', cfg.shade / 100)
  setWallpaper(cfg.scene)
  $('#clock').hidden = !cfg.clock
  $('#speed').hidden = !cfg.speed
  if ($('#engine').dataset.current !== cfg.engine) {
    $('#engine').dataset.current = cfg.engine
    $('#engine').title = 'Поиск · ' + cfg.engine
    $('#engine').innerHTML = icon('down')
    $('#engine').prepend(logo(cfg.engine))
    if (!page?.url) $('#security').replaceChildren(logo(cfg.engine))
  }
  document
    .querySelectorAll('[data-engine]')
    .forEach((b) =>
      b.setAttribute('aria-pressed', b.dataset.engine === cfg.engine),
    )
  const options = {
    rail: cfg.rail,
    delay: cfg.delay,
    keep: cfg.keep,
    fast: cfg.fast,
  }
  if (JSON.stringify(options) !== previousOptions) {
    send('settings', options)
    previousOptions = JSON.stringify(options)
  }
}
let previousOptions
$('#scene').onclick = () => {
  const keys = Object.keys(scenes)
  cfg.scene = keys[(keys.indexOf(cfg.scene) + 1) % keys.length]
  category = currentGroup()
  apply()
  if (panel === 'settings') settings()
}
$('#engine').onclick = () => ($('#engines').hidden = !$('#engines').hidden)
engineOptions($('#engines'))
function go(text, shortcut = false) {
  if (!text.trim()) return
  if (panel) show('')
  document.activeElement.blur()
  send('go', { text, engine: cfg.engine, newTab: shortcut && cfg.newTab })
}
for (const form of [$('#search'), $('#omnibox')])
  form.onsubmit = (e) => {
    e.preventDefault()
    const input = form.querySelector('input')
    go(input.value)
    if (form.id === 'search') input.value = ''
  }
$('#address').onfocus = (e) => e.target.select()
$('#address').onblur = (e) => (e.target.value = page?.url || '')
function shortcuts() {
  $('#speed').replaceChildren()
  links.forEach(([name, url, brand], idx) => {
    const wrap = document.createElement('div')
    const b = button('', () => go(url, true), name + ' · ' + url)
    b.setAttribute('aria-label', name)
    const tile = document.createElement('span')
    if (brand) {
      const img = document.createElement('img')
      img.src = 'icons/' + brand + '.svg'
      tile.append(img)
    } else tile.textContent = name[0].toUpperCase()
    const label = document.createElement('small')
    label.textContent = name
    b.append(tile, label)
    b.oncontextmenu = () => edit(idx)
    const pen = button('', () => edit(idx), 'Изменить')
    pen.innerHTML = icon('edit')
    pen.className = 'pen'
    wrap.append(b, pen)
    $('#speed').append(wrap)
  })
  if (links.length < 8) {
    const add = button('', () => edit(-1), 'Добавить сайт')
    add.innerHTML = '<span>' + icon('plus') + '</span><small>Добавить</small>'
    add.id = 'add'
    $('#speed').append(add)
  }
}
function edit(idx) {
  editing = idx
  $('#label').value = links[idx]?.[0] || ''
  $('#url').value = links[idx]?.[1] || ''
  $('#url').setCustomValidity('')
  $('#remove').hidden = idx < 0
  $('dialog').showModal()
}
function finishEdit() {
  save('links', links)
  shortcuts()
  $('dialog').close()
}
$('#remove').onclick = () => {
  links.splice(editing, 1)
  finishEdit()
}
$('#cancel').onclick = () => $('dialog').close()
$('#url').oninput = (e) => e.target.setCustomValidity('')
$('#edit').onsubmit = (e) => {
  e.preventDefault()
  const name = $('#label').value.trim()
  if (!name) return $('#label').focus()
  const input = $('#url')
  let url = input.value.trim()
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url
  if (!URL.canParse(url) || new URL(url).username || new URL(url).password) {
    input.setCustomValidity('Введите адрес сайта без логина и пароля')
    return input.reportValidity()
  }
  const old = links[editing]
  links[editing < 0 ? links.length : editing] = [
    name,
    url,
    old?.[1] === url ? old[2] : null,
  ]
  finishEdit()
}
function star() {
  $('#star').classList.toggle(
    'marked',
    marks.some((m) => m.url === page?.url),
  )
}
function bookmark() {
  if (!page?.url) return show('bookmarks')
  const i = marks.findIndex((m) => m.url === page.url)
  if (i < 0) marks.unshift({ url: page.url, title: page.title })
  else marks.splice(i, 1)
  save('marks', marks)
  star()
  if (panel === 'bookmarks') list()
  notice(i < 0 ? 'Закладка добавлена' : 'Закладка удалена')
}
$('#star').onclick = bookmark
const tabNodes = new Map()
function render(state) {
  tabs = state.items
  const changed = page?.id !== state.active
  page = tabs.find((t) => t.id === state.active)
  if (changed) {
    $('#address').blur()
    $('#engines').hidden = true
    if (page.url) dismissWelcome()
  }
  if (changed || document.activeElement !== $('#address'))
    $('#address').value = page.url
  if ($('#home').hidden !== !!page.url) {
    $('#home').hidden = !!page.url
    clock()
  }
  $('#error').hidden = !page.error
  $('#error p').textContent = page.error || ''
  $('aside [data-cmd="home"]').classList.toggle('current', !page.url && !panel)
  $('[data-cmd="back"]').disabled = !state.back
  $('[data-cmd="forward"]').disabled = !state.forward
  const reload = $('#reload')
  const action = page.loading ? 'stop' : 'reload'
  if (reload.dataset.cmd !== action) {
    reload.dataset.cmd = action
    reload.innerHTML = icon(page.loading ? 'x' : 'refresh')
    reload.title = page.loading ? 'Остановить' : 'Обновить (Ctrl+R)'
  }
  const security = !page.url
    ? cfg.engine
    : page.url.startsWith('https:') && !page.error
      ? 'lock'
      : 'globe'
  if ($('#security').dataset.type !== security) {
    $('#security').dataset.type = security
    if (!page.url) $('#security').replaceChildren(logo(cfg.engine))
    else $('#security').innerHTML = icon(security)
  }
  star()
  // Keep live tab buttons and focus intact when a title or loading state changes.
  const strip = $('#tabs')
  const ids = new Set(tabs.map((t) => t.id))
  for (const [id, tab] of tabNodes)
    if (!ids.has(id)) {
      tab.remove()
      tabNodes.delete(id)
    }
  for (const t of tabs) {
    let tab = tabNodes.get(t.id)
    if (!tab) {
      const id = t.id
      tab = document.createElement('div')
      tab.className = 'tab'
      tab.onauxclick = (e) => {
        if (e.button === 1) send('close', id)
      }
      const pick = button('', () => send('select', id))
      pick.append(document.createElement('i'), document.createElement('span'))
      const close = button('', () => send('close', id), 'Закрыть вкладку')
      close.innerHTML = icon('x')
      tab.append(pick, close)
      strip.append(tab)
      tabNodes.set(id, tab)
    }
    tab.classList.toggle('selected', t === page)
    const kind = t.asleep
      ? 'moon'
      : t.loading
        ? 'refresh'
        : t.url
          ? 'globe'
          : 'home'
    const pick = tab.firstChild
    if (tab.dataset.kind !== kind) {
      tab.dataset.kind = kind
      tab.dataset.asleep = t.asleep
      pick.firstChild.innerHTML = icon(kind)
    }
    if (pick.title !== t.title)
      pick.title = pick.lastChild.textContent = t.title
  }
  if (changed) $('.selected').scrollIntoView({ inline: 'nearest' })
  if (panel === 'agent') assistantSite(page.url)
  if (panel === 'all' || panel === 'power') list()
}
$('#tabs').onwheel = (e) => ($('#tabs').scrollLeft += e.deltaY)
function show(name) {
  panel = name
  $('#panel').hidden = !name
  document.body.classList.toggle('open', !!name)
  send('panel', name)
  $('#agent-button').classList.toggle('current', name === 'agent')
  $('aside [data-cmd="home"]').classList.toggle('current', !page?.url && !name)
  document
    .querySelectorAll('aside [data-panel]')
    .forEach((b) => b.classList.toggle('current', b.dataset.panel === name))
  if (!name) return
  $('#panel h2').textContent = headings[name]
  $('#panel').scrollTop = 0
  if (name === 'agent') return assistantPanel()
  if (name === 'settings') {
    category = currentGroup()
    section = 'view'
    settings()
  } else list()
}
$('#hide').onclick = () => show('')
function memory() {
  const label = document.createElement('label')
  label.textContent = 'Выгружать через'
  const select = document.createElement('select')
  for (const min of [0, 1, 5, 15, 30, 60])
    select.add(
      new Option(min ? min + ' мин' : 'Никогда', min, false, cfg.delay === min),
    )
  select.onchange = () => {
    cfg.delay = Number(select.value)
    apply()
  }
  label.append(select)
  $('#body').append(label)
}
async function picture(file) {
  if (!file) return
  try {
    if (
      !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
      file.size > 20 * 1024 * 1024
    )
      throw Error()
    const bitmap = await createImageBitmap(file)
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 1920 / Math.max(bitmap.width, bitmap.height))
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const data = canvas.toDataURL('image/jpeg', 0.87)
    if (data.length > 1800000 || !data.startsWith('data:image/jpeg'))
      throw Error()
    localStorage.setItem('picture', data)
    custom = data
    scenes.custom = 'Мой фон'
    cfg.scene = 'custom'
    apply()
    if (panel === 'settings') settings()
  } catch {
    notice('Выберите изображение JPG, PNG или WebP поменьше')
  }
}
function group(title) {
  const h = document.createElement('h3')
  h.textContent = title
  $('#body').append(h)
}
function choices(labels, selected, fn) {
  const line = document.createElement('div')
  line.className = 'choices'
  for (const [id, text] of Object.entries(labels)) {
    const b = button(text, () => fn(id))
    b.dataset.choice = id
    b.setAttribute('aria-pressed', id === selected)
    line.append(b)
  }
  $('#body').append(line)
  return line
}
function row(name, control) {
  const label = document.createElement('label')
  label.append(name, control)
  $('#body').append(label)
}
function toggle(key, name, notify) {
  const box = document.createElement('input')
  box.type = 'checkbox'
  box.id = 'pref-' + key
  box.checked = cfg[key]
  box.onchange = () => {
    cfg[key] = box.checked
    apply()
    notify?.()
  }
  row(name, box)
}
function changeSection(id) {
  section = id
  $('#panel').scrollTop = 0
  settings()
}
function appearance() {
  group('Стиль главной')
  const mode = choices(
    { art: 'Рисованный', clean: 'Современный' },
    cfg.illustrated ? 'art' : 'clean',
    (id) => {
      cfg.illustrated = id === 'art'
      apply()
      settings()
    },
  )
  mode.classList.add('samples')
  for (const b of mode.children) {
    const sample = document.createElement('span')
    sample.style.backgroundImage =
      'linear-gradient(#15122842,#14102852),url(' +
      imagePath(cfg.scene, true) +
      ')'
    sample.textContent = '10:24'
    b.prepend(sample)
  }
  group('Тема браузера')
  choices(
    { light: 'Светлая', dark: 'Тёмная', system: 'Системная' },
    cfg.autoTheme ? 'system' : cfg.dark ? 'dark' : 'light',
    (id) => {
      cfg.autoTheme = id === 'system'
      cfg.dark = id === 'dark'
      apply()
      settings()
    },
  )
  group('Цвет акцента')
  const colors = document.createElement('div')
  colors.className = 'row'
  colors.id = 'colors'
  for (const [name, color] of Object.entries({
    Сирень: '#bba6ff',
    Сакура: '#ffabc4',
    Персик: '#ffbd80',
    Мёд: '#f9dd78',
    Мята: '#97e2c2',
    Небо: '#99cbff',
  })) {
    const b = button(
      '',
      () => {
        cfg.accent = color
        apply()
        settings()
      },
      name,
    )
    b.style.background = color
    b.classList.toggle('chosen', cfg.accent === color)
    b.setAttribute('aria-pressed', cfg.accent === color)
    colors.append(b)
  }
  $('#body').append(colors)
  toggle('clock', 'Часы', settings)
  if (cfg.clock) {
    toggle('date', 'Показывать дату')
    toggle('seconds', 'Секунды')
    toggle('hour12', '12-часовой формат')
  }
  toggle('speed', 'Быстрый доступ', settings)
  if (cfg.speed) toggle('labels', 'Подписи ярлыков')
  toggle('motion', 'Анимации')
  const replay = button('Повторить Hello', () => {
    show('')
    if (page.url) send('home')
    playWelcome()
  })
  replay.id = 'replay'
  $('#body').append(replay)
}
function wallpapers() {
  const body = $('#body')
  group('Коллекция · ' + Object.keys(scenes).length)
  choices(
    Object.fromEntries(Object.keys(collections).map((k) => [k, k])),
    category,
    (id) => {
      category = id
      settings()
    },
  )
  const walls = document.createElement('div')
  walls.id = 'walls'
  walls.className = 'row'
  body.append(walls)
  const current = { ...collections[category] }
  if (custom) current.custom = scenes.custom
  for (const [key, name] of Object.entries(current)) {
    const b = button(name, () => {
      cfg.scene = key
      apply()
      for (const option of walls.children)
        option.classList.toggle('chosen', option === b)
    })
    b.dataset.scene = key
    b.style.backgroundImage =
      'linear-gradient(transparent 30%,#100e27c9),url(' +
      imagePath(key, true) +
      ')'
    b.classList.toggle('chosen', key === cfg.scene)
    walls.append(b)
  }
  const input = document.createElement('input')
  input.type = 'file'
  input.hidden = true
  input.accept = 'image/png,image/jpeg,image/webp'
  input.onchange = () => picture(input.files[0])
  body.append(
    input,
    button('＋ Свой фон', () => input.click()),
  )
  if (custom)
    body.append(
      button('Удалить мой фон', () => {
        localStorage.removeItem('picture')
        custom = null
        delete scenes.custom
        if (cfg.scene === 'custom') cfg.scene = 'sakura'
        apply()
        settings()
      }),
    )
  const slider = document.createElement('input')
  slider.id = 'shade'
  slider.type = 'range'
  slider.min = 0
  slider.max = 85
  slider.value = cfg.shade
  slider.oninput = () => {
    cfg.shade = Number(slider.value)
    $('#home').style.setProperty('--shade', cfg.shade / 100)
  }
  slider.onchange = () => apply()
  row('Затемнение', slider)
  toggle('rotate', 'Случайный фон при запуске')
}
function browserSettings() {
  group('Поисковая система')
  const enginesBox = document.createElement('div')
  enginesBox.id = 'providers'
  engineOptions(enginesBox)
  $('#body').append(enginesBox)
  enginesBox
    .querySelectorAll('button')
    .forEach((b) =>
      b.setAttribute('aria-pressed', b.dataset.engine === cfg.engine),
    )
  group('Навигация')
  toggle('rail', 'Боковая панель')
  toggle('newTab', 'Открывать ярлыки в новой вкладке')
  toggle('history', 'Сохранять историю')
  group('Скорость и память')
  toggle('fast', 'Подготовить пустую вкладку')
  const p = document.createElement('p')
  p.textContent =
    'Aero заранее создаёт одно пустое окно страницы в памяти, без обращения к сайтам.'
  $('#body').append(p)
  const keep = document.createElement('select')
  keep.id = 'keep'
  for (const n of [0, 1, 2, 3, 5, 10])
    keep.add(
      new Option(
        n ? 'Последние ' + n : 'Только активную',
        n,
        false,
        cfg.keep === n,
      ),
    )
  keep.onchange = () => {
    cfg.keep = Number(keep.value)
    apply()
  }
  row('Держать в памяти', keep)
  memory()
  $('#body').append(button('Управление вкладками →', () => show('power')))
}
function settings() {
  const body = $('#body')
  body.replaceChildren()
  const menu = choices(
    { view: 'Вид', walls: 'Фоны', browser: 'Браузер' },
    section,
    changeSection,
  )
  menu.classList.add('sections')
  ;({ view: appearance, walls: wallpapers, browser: browserSettings })[
    section
  ]()
}
function list() {
  const body = $('#body')
  body.replaceChildren()
  const items = {
    history: visits,
    bookmarks: marks,
    downloads: files,
    all: tabs,
    power: tabs,
  }[panel]
  if (panel === 'power') {
    memory()
    const count = tabs.filter((t) => t.asleep).length
    body.insertAdjacentHTML(
      'beforeend',
      '<p>Выгружено вкладок: ' +
        count +
        '. При возврате сайт загрузится заново. Несохранённые данные могут пропасть.</p>',
    )
  }
  if (panel === 'downloads' && items.length)
    body.insertAdjacentHTML(
      'beforeend',
      '<p>Нажмите на скачанный файл, чтобы показать его в папке.</p>',
    )
  if (panel === 'history' && items.length)
    body.append(
      button('Очистить историю', () => {
        visits = []
        save('history', visits)
        list()
      }),
    )
  if (!items.length)
    body.insertAdjacentHTML('beforeend', '<p>Здесь пока пусто</p>')
  for (const item of items) {
    const row = document.createElement('div')
    row.className = 'entry'
    const b = button(
      '',
      () => {
        if (panel === 'downloads') send('folder', item.id)
        else if (items === tabs) {
          show('')
          send('select', item.id)
        } else go(item.url)
      },
      item.url || item.name,
    )
    b.textContent = item.title || item.name
    const small = document.createElement('small')
    small.textContent =
      item.state || (item.asleep ? 'Спит · ' : '') + (item.url || 'Aero')
    b.append(small)
    row.append(b)
    if (panel === 'bookmarks')
      row.append(
        button(
          '×',
          () => {
            marks.splice(marks.indexOf(item), 1)
            save('marks', marks)
            star()
            list()
          },
          'Удалить',
        ),
      )
    body.append(row)
  }
}
document.onclick = (e) => {
  if (!e.target.closest('#engine')) $('#engines').hidden = true
  const b = e.target.closest('button')
  if (!b) return
  const { cmd, panel: name, link } = b.dataset
  if (name) show(name === panel ? '' : name)
  if (cmd) {
    if (panel && ['home', 'new'].includes(cmd)) show('')
    send(cmd)
  }
  if (link) go(link, true)
}
listen((type, data) => {
  switch (type) {
    case 'agent-home':
      if (page.url || page.id !== data.tab || panel !== 'agent') break
      if (data.op === 'wallpaper') $('#scene').click()
      if (data.op === 'query') $('#search input').value = data.value
      break
    case 'usage':
      assistantUsage(data)
      break
    case 'agent':
      if (panel === 'agent') assistantUpdate(data)
      break
    case 'tabs':
      render(data)
      break
    case 'notice':
      notice(data)
      break
    case 'files':
      files = data
      if (panel === 'downloads') list()
      else notice(data[0].state + ' · ' + data[0].name)
      break
    case 'visit':
      if (!cfg.history) break
      visits = [data, ...visits.filter((m) => m.url !== data.url)].slice(0, 300)
      save('history', visits)
      if (panel === 'history') list()
      break
    case 'key':
      if (data === 'escape') {
        if (!welcome.hidden) return dismissWelcome()
        $('dialog').close()
        $('#engines').hidden = true
        $('#address').blur()
        if (panel) show('')
      } else if (data === 'address') {
        $('#address').focus()
        $('#address').select()
      } else if (data === 'bookmark') bookmark()
      else show(data)
  }
})
if (!localStorage.getItem('greeted-v3')) {
  localStorage.setItem('greeted-v3', '1')
  playWelcome()
}
shortcuts()
apply()
send('ready')

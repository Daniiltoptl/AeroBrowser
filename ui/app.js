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
const cfg = {
  scene: 'sakura',
  rail: true,
  clock: true,
  speed: true,
  dark: false,
  shade: 12,
  delay: 15,
  accent: '#bba6ff',
  engine: 'Google',
  ...read('prefs', {}),
}
let links = read('links', defaults),
  visits = read('history', []),
  marks = read('marks', []),
  files = []
let page,
  panel = '',
  tabs = [],
  editing,
  toastTimer
const engines = ['Google', 'Яндекс', 'DuckDuckGo']
const scenes = { sakura: 'Закат у Фудзи', aurora: 'Северное сияние' }
let custom = localStorage.getItem('picture')
if (custom) scenes.custom = 'Мой фон'
else if (cfg.scene === 'custom') cfg.scene = 'sakura'
const headings = {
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
  const now = new Date()
  $('time').textContent = now.toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
  })
  const day = now.toLocaleDateString('ru-RU', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
  $('#date').textContent = day[0].toUpperCase() + day.slice(1)
  setTimeout(clock, 60010 - now.getSeconds() * 1000 - now.getMilliseconds())
}
function apply() {
  save('prefs', cfg)
  document.body.classList.toggle('dark', cfg.dark)
  document.body.classList.toggle('thin', !cfg.rail)
  document.body.style.setProperty('--accent', cfg.accent)
  const home = $('#home')
  home.style.setProperty('--shade', cfg.shade / 100)
  if (home.dataset.scene !== cfg.scene) {
    home.style.setProperty(
      '--picture',
      'url(' + (cfg.scene === 'custom' ? custom : cfg.scene + '.png') + ')',
    )
    home.dataset.scene = cfg.scene
  }
  $('#scene span').textContent = scenes[cfg.scene]
  $('#clock').hidden = !cfg.clock
  $('#speed').hidden = !cfg.speed
  $('#engine').innerHTML =
    (cfg.engine === 'Google'
      ? '<img src="icons/Google.svg">'
      : cfg.engine === 'Яндекс'
        ? '<b>Я</b>'
        : '<strong>D</strong>') + icon('down')
  send('settings', { rail: cfg.rail, delay: cfg.delay })
}
$('#scene').onclick = () => {
  const keys = Object.keys(scenes)
  cfg.scene = keys[(keys.indexOf(cfg.scene) + 1) % keys.length]
  apply()
  if (panel === 'settings') settings()
}
$('#engine').onclick = () => ($('#engines').hidden = !$('#engines').hidden)
for (const engine of engines)
  $('#engines').append(
    button(engine, () => {
      cfg.engine = engine
      apply()
      $('#engines').hidden = true
      if (panel === 'settings') settings()
    }),
  )
function go(text) {
  if (!text.trim()) return
  if (panel) show('')
  document.activeElement.blur()
  send('go', { text, engine: cfg.engine })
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
    const b = button('', () => go(url), url)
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
function render(state) {
  tabs = state.items
  const changed = page?.id !== state.active
  page = tabs.find((t) => t.id === state.active)
  if (changed) $('#address').blur()
  if (changed || document.activeElement !== $('#address'))
    $('#address').value = page.url
  $('#home').hidden = !!page.url
  $('#error').hidden = !page.error
  $('#error p').textContent = page.error || ''
  $('aside [data-cmd="home"]').classList.toggle('current', !page.url && !panel)
  $('[data-cmd="back"]').disabled = !state.back
  $('[data-cmd="forward"]').disabled = !state.forward
  $('#reload').dataset.cmd = page.loading ? 'stop' : 'reload'
  $('#reload').innerHTML = icon(page.loading ? 'x' : 'refresh')
  $('#reload').title = page.loading ? 'Остановить' : 'Обновить (Ctrl+R)'
  $('#security').innerHTML = icon(
    !page.url
      ? 'search'
      : page.url.startsWith('https:') && !page.error
        ? 'lock'
        : 'globe',
  )
  star()
  $('#tabs').replaceChildren(
    ...tabs.map((t) => {
      const tab = document.createElement('div')
      tab.className = 'tab' + (t === page ? ' selected' : '')
      tab.dataset.asleep = t.asleep
      tab.onauxclick = (e) => {
        if (e.button === 1) send('close', t.id)
      }
      const pick = button('', () => send('select', t.id), t.title)
      pick.innerHTML = icon(
        t.asleep ? 'moon' : t.loading ? 'refresh' : t.url ? 'globe' : 'home',
      )
      const text = document.createElement('span')
      text.textContent = t.title
      pick.append(text)
      const close = button('', () => send('close', t.id), 'Закрыть вкладку')
      close.innerHTML = icon('x')
      tab.append(pick, close)
      return tab
    }),
  )
  if (changed) $('.selected').scrollIntoView({ inline: 'nearest' })
  if (panel === 'all' || panel === 'power') list()
}
$('#tabs').onwheel = (e) => ($('#tabs').scrollLeft += e.deltaY)
function show(name) {
  panel = name
  $('#panel').hidden = !name
  document.body.classList.toggle('open', !!name)
  send('panel', !!name)
  $('aside [data-cmd="home"]').classList.toggle('current', !page?.url && !name)
  document
    .querySelectorAll('aside [data-panel]')
    .forEach((b) => b.classList.toggle('current', b.dataset.panel === name))
  if (!name) return
  $('#panel h2').textContent = headings[name]
  if (name === 'settings') settings()
  else list()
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
    $('#home').dataset.scene = ''
    apply()
    if (panel === 'settings') settings()
  } catch {
    notice('Выберите изображение JPG, PNG или WebP поменьше')
  }
}
function settings() {
  const body = $('#body')
  body.innerHTML =
    '<h3>Рисованные фоны</h3><div class="row" id="walls"></div><label>Затемнение<input type="range" min="0" max="85" id="shade"></label><h3>Цвет акцента</h3><div class="row" id="colors"></div>'
  for (const [key, name] of Object.entries(scenes)) {
    const b = button(name, () => {
      cfg.scene = key
      apply()
      settings()
    })
    b.style.backgroundImage =
      'linear-gradient(transparent,#171536ab),url(' +
      (key === 'custom' ? custom : key + '.png') +
      ')'
    b.classList.toggle('chosen', cfg.scene === key)
    $('#walls').append(b)
  }
  const input = document.createElement('input')
  input.type = 'file'
  input.hidden = true
  input.accept = 'image/png,image/jpeg,image/webp'
  input.onchange = () => picture(input.files[0])
  $('#walls').after(
    input,
    button('＋ Свой фон', () => input.click()),
  )
  if (custom)
    input.after(
      button('Удалить мой фон', () => {
        localStorage.removeItem('picture')
        custom = null
        delete scenes.custom
        if (cfg.scene === 'custom') cfg.scene = 'sakura'
        apply()
        settings()
      }),
    )
  $('#shade').value = cfg.shade
  $('#shade').oninput = (e) => {
    cfg.shade = Number(e.target.value)
    apply()
  }
  for (const color of [
    '#bba6ff',
    '#ffabc4',
    '#ffbd80',
    '#f9dd78',
    '#97e2c2',
    '#99cbff',
  ]) {
    const b = button(
      '',
      () => {
        cfg.accent = color
        apply()
        settings()
      },
      color,
    )
    b.style.background = color
    b.classList.toggle('chosen', cfg.accent === color)
    $('#colors').append(b)
  }
  for (const [key, name] of Object.entries({
    dark: 'Тёмная тема',
    rail: 'Боковая панель',
    clock: 'Часы и дата',
    speed: 'Быстрый доступ',
  })) {
    const label = document.createElement('label')
    label.textContent = name
    const box = document.createElement('input')
    box.type = 'checkbox'
    box.checked = cfg[key]
    box.onchange = () => {
      cfg[key] = box.checked
      apply()
    }
    label.append(box)
    body.append(label)
  }
  const search = document.createElement('label')
  search.textContent = 'Поиск'
  const select = document.createElement('select')
  for (const name of engines)
    select.add(new Option(name, name, false, name === cfg.engine))
  select.onchange = () => {
    cfg.engine = select.value
    apply()
  }
  search.append(select)
  body.append(search)
  body.insertAdjacentHTML('beforeend', '<h3>Экономия памяти</h3>')
  memory()
  body.append(button('Управление вкладками →', () => show('power')))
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
  if (link) go(link)
}
listen((type, data) => {
  switch (type) {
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
      visits = [data, ...visits.filter((m) => m.url !== data.url)].slice(0, 300)
      save('history', visits)
      if (panel === 'history') list()
      break
    case 'key':
      if (data === 'escape') {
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
clock()
shortcuts()
apply()
send('ready')

// Expose a small set of home actions, never the privileged browser DOM.
const { safe, searchURL } = require('../navigation')
function homeState(data) {
  const links = (Array.isArray(data.links) ? data.links : [])
    .slice(0, 8)
    .filter(
      (pair) =>
        Array.isArray(pair) && typeof pair[0] === 'string' && safe(pair[1]),
    )
    .map(([name, url]) => ({ name: name.slice(0, 100), url }))
  return { links, engine: data.engine, query: '' }
}
function homeContext(home) {
  const items = [
    { kind: 'field', label: 'Поиск в интернете' },
    { kind: 'button', label: 'Сменить фон' },
    ...home.links.map((link) => ({ kind: 'link', label: link.name })),
  ]
  return {
    items: items.map((item, id) => ({ ...item, id })),
    snippets: [
      'Главная страница Aero',
      home.query
        ? 'Поиск заполнен. Для запуска используй enter.'
        : 'Строка поиска пуста.',
    ],
  }
}
function homeShortcut(goal, home) {
  const command = goal.trim().replace(/[.!]$/, '')
  if (/^(смени|поменяй|переключи) (фон|обои)( на главной)?$/i.test(command))
    return { op: 'click', id: 1 }
  const open = command.match(/^открой\s+(.+)$/i)
  if (open) {
    const index = home.links.findIndex(
      (l) => l.name.toLowerCase() === open[1].toLowerCase(),
    )
    if (index >= 0) return { op: 'click', id: index + 2 }
  }
  const query = command.match(
    /^(?:найди в интернете|поищи|загугли)\s+(.{1,500})$/i,
  )?.[1]
  if (query)
    return home.query
      ? { op: 'enter', id: 0 }
      : { op: 'type', id: 0, text: query }
}
function destination(home, action) {
  if (action.op === 'enter' && action.id === 0 && home.query)
    return searchURL(home.query, home.engine)
  if (action.op === 'click' && action.id >= 2)
    return home.links[action.id - 2]?.url
}
module.exports = { homeState, homeContext, homeShortcut, destination }

const engines = {
  Google: 'https://www.google.com/search?q=',
  Яндекс: 'https://ya.ru/search/?text=',
  DuckDuckGo: 'https://duckduckgo.com/?q=',
}

function safe(url) {
  try {
    const u = new URL(url)
    return (
      ['https:', 'http:'].includes(u.protocol) && !u.username && !u.password
    )
  } catch {
    return false
  }
}

function resolve(input, engine) {
  const s = input.trim()
  if (!s) return null
  if (safe(s)) return new URL(s).href
  const local = /^(localhost|127\.0\.0\.1|\[::1\])([:/?#]|$)/i.test(s)
  if (
    !/\s/.test(s) &&
    (local || /^[^:/?#@]+\.[^:/?#@]+(:\d+)?([/?#]|$)/.test(s))
  ) {
    const url = (local ? 'http://' : 'https://') + s
    if (safe(url)) return new URL(url).href
  }
  if (/^[a-z][\w+.-]*:/i.test(s)) return null
  return searchURL(s, engine)
}
function searchURL(s, engine) {
  return (
    (Object.hasOwn(engines, engine) ? engines[engine] : engines.Google) +
    encodeURIComponent(s)
  )
}

function canSleep(tab, active, minutes, now) {
  return Boolean(
    minutes &&
    tab !== active &&
    tab.view &&
    !tab.edited &&
    !tab.audible &&
    !tab.loading &&
    !tab.error &&
    now - tab.last >= minutes * 60000,
  )
}
module.exports = { safe, resolve, searchURL, canSleep }

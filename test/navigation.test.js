const test = require('node:test')
const assert = require('node:assert/strict')
const { safe, resolve, canSleep } = require('../navigation')
test('URLs, IDNs and local servers', () => {
  assert.equal(resolve('example.org'), 'https://example.org/')
  assert.equal(resolve('пример.рф'), 'https://xn--e1afmkfd.xn--p1ai/')
  assert.equal(resolve('localhost:8080/test'), 'http://localhost:8080/test')
  assert.equal(
    resolve('https://example.com/A?b=1'),
    'https://example.com/A?b=1',
  )
})
test('search handles punctuation and Unicode', () => {
  for (const [engine, base] of Object.entries({
    Google: 'https://www.google.com/search?q=',
    Яндекс: 'https://ya.ru/search/?text=',
    DuckDuckGo: 'https://duckduckgo.com/?q=',
  })) {
    assert.equal(
      resolve('рисунок + арт & иллюстрация', engine),
      base + encodeURIComponent('рисунок + арт & иллюстрация'),
    )
  }
})
test('reject unsafe scheme and credentials', () => {
  for (const url of [
    'javascript:alert(1)',
    'file:///tmp/a',
    'data:text/html,test',
    'https://user:pass@example.com',
    'mailto:me@example.com',
  ]) {
    assert.equal(safe(url), false)
    assert.equal(resolve(url), null)
  }
})
test('sleep protects active, recently hidden, edited, playing, loading and failed tabs', () => {
  const tab = { view: true, last: 100 }
  assert.equal(canSleep(tab, {}, 1, 60100), true)
  assert.equal(canSleep(tab, {}, 0, 60100), false)
  assert.equal(canSleep(tab, tab, 1, 60100), false)
  assert.equal(canSleep(tab, {}, 1, 60099), false)
  for (const flag of ['edited', 'audible', 'loading', 'error'])
    assert.equal(canSleep({ ...tab, [flag]: true }, {}, 1, 60100), false)
})

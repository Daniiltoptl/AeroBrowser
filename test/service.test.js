const { test } = require('node:test')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { mkdtempSync, rmSync, writeFileSync, readFileSync } = require('node:fs')
const { execFileSync } = require('node:child_process')
const { join } = require('node:path')
const { tmpdir } = require('node:os')
const { quotas, cost } = require('../agent/quota')
const { serve } = require('../agent/service')
const { request } = require('../agent/client')
function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), 'aero-usage-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
test('usage is weighted, persistent and rolling for five hours and seven days', (t) => {
  const dir = temp(t)
  let now = Date.now()
  const load = () => quotas(dir, '192.0.2.1', () => now)
  const user = () => load()('192.0.2.2')
  const sample = { goal: 'Hi', history: [], context: { items: [] } }
  assert.ok(cost(sample) < cost({ ...sample, goal: 'x'.repeat(1500) }))
  assert.equal(load()('192.0.2.1').charge(100000), true)
  assert.deepEqual(load()('192.0.2.1').view(), { unlimited: true })
  assert.deepEqual(user().view(), { hours: 100, week: 100 })
  for (let i = 0; i < 5; i++) {
    assert.ok(user().charge(800))
    assert.equal(user().charge(1), false)
    now += 5 * 3600000
  }
  assert.deepEqual(user().view(), { hours: 100, week: 0 })
  assert.equal(user().charge(1), false)
  now += 143 * 3600000
  assert.deepEqual(user().view(), { hours: 100, week: 20 })
})
test('HTTPS without invitations, private context, peer address, valid actions and limits', async (t) => {
  const directory = temp(t)
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-subj',
      '/CN=agent.aero.invalid',
      '-addext',
      'subjectAltName=DNS:agent.aero.invalid',
      '-keyout',
      'tls.key',
      '-out',
      'tls.pem',
    ],
    { cwd: directory, stdio: 'ignore' },
  )
  writeFileSync(join(directory, 'exempt'), '192.0.2.1')
  let count = 0
  const server = await serve({
    directory,
    port: 0,
    host: '127.0.0.1',
    answer: async (task) => {
      count++
      assert.deepEqual(task.context, { items: [], snippets: [] })
      return JSON.stringify({ turn: task.nonce, op: 'done', text: 'hi' })
    },
  })
  t.after(() => server.close())
  const target = {
    host: '127.0.0.1',
    port: server.port,
    ca: readFileSync(join(directory, 'tls.pem')),
    servername: 'agent.aero.invalid',
  }
  const post = (url, data) =>
    request(url, data, AbortSignal.timeout(5000), target)
  assert.equal((await post('/pair', {})).status, 404)
  assert.equal((await post('/chat', {})).status, 400)
  assert.deepEqual((await post('/usage', {})).usage, { hours: 100, week: 100 })
  const task = {
    chat: true,
    ip: '192.0.2.1',
    nonce: randomUUID(),
    goal: 'Hello',
    context: { items: [], snippets: ['private'] },
    history: [],
  }
  const res = await post('/chat', task)
  assert.equal(res.status, 200)
  assert.ok(res.usage.hours < 100)
  assert.equal(JSON.parse(res.result).text, 'hi')
  quotas(directory)('127.0.0.1').charge(800, true)
  assert.equal((await post('/chat', task)).status, 429)
  assert.equal(count, 1)
})

test('only bounded attachments are passed to the web composer', () => {
  const { validateFiles } = require('../agent/files')
  const file = { name: 'note.txt', type: 'text/plain', data: 'Пример' }
  assert.deepEqual(validateFiles([file]), [file])
  for (const invalid of [
    { ...file, name: '../test' },
    { ...file, type: 'application/pdf' },
    { ...file, data: 'a'.repeat(12001) },
    { ...file, name: 'note.jpg', type: 'image/jpeg', data: 'AAAA' },
  ])
    assert.equal(validateFiles([invalid]), null)
  assert.equal(validateFiles([file, file, file, file]), null)
  const { prompt, parse } = require('../agent/protocol')
  const line = prompt('test', 'nonce', {}, [], [], true, [file])
    .split('\n')
    .at(-1)
  assert.equal(JSON.parse(line).files[0].text, file.data)
  const text = 'a'.repeat(6800)
  assert.equal(
    parse(JSON.stringify({ turn: 'nonce', op: 'done', text }), 'nonce', [])
      .text,
    text,
  )
})
test('home search submits only to a configured engine, not to a model-supplied URL', () => {
  const {
    homeState,
    homeContext,
    homeShortcut,
    destination,
  } = require('../agent/home')
  const home = homeState({
    engine: 'Google',
    links: [
      ['Test', 'https://example.com/'],
      ['bad', 'file:///secret'],
    ],
  })
  assert.equal(homeContext(home).items.length, 3)
  assert.equal(
    destination(home, homeShortcut('Открой Test', home)),
    'https://example.com/',
  )
  home.query = 'https://somewhere.invalid'
  assert.equal(
    new URL(destination(home, { op: 'enter', id: 0 })).hostname,
    'www.google.com',
  )
})

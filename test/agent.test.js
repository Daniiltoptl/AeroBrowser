const test = require('node:test')
const assert = require('node:assert/strict')
const { parse } = require('../agent/protocol')
const { listen, baseURL, post } = require('../agent/relay')
test('chat cannot supply code, unrelated turns, arbitrary coordinates or out-of-range targets', () => {
  const items = [{ kind: 'field', label: 'Query' }]
  const accept = (data) =>
    parse(JSON.stringify({ turn: '123', ...data }), '123', items)
  assert.deepEqual(accept({ op: 'type', id: 0, text: 'Aero' }), {
    op: 'type',
    id: 0,
    text: 'Aero',
    label: 'Query',
  })
  for (const data of [
    { op: 'script' },
    { op: 'click', id: 0 },
    { op: 'scroll', direction: 9 },
    { op: 'type', id: 2, text: 'abc' },
    { op: 'type', id: 0, text: 'abc\n' },
    { op: 'done', text: 'ok', turn: '456' },
  ])
    assert.equal(accept(data), null)
})
test('server accepts only single-use invites; rejects unpaired and revoked devices', async (t) => {
  for (const url of [
    'http://site.com',
    'file:///tmp',
    'https://a:b@domain.com',
    'https://example.com/login',
  ])
    assert.throws(() => baseURL(url))
  const devices = {}
  const server = await listen({
    port: 0,
    devices,
    save: () => {},
    answer: async () => 'ok',
  })
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.port
  const code = server.invite()
  const { session } = await post(url, '/pair', { code })
  await assert.rejects(post(url, '/pair', { code }))
  const data = {
    nonce: require('node:crypto').randomUUID(),
    context: { items: [] },
    goal: 'abc',
    history: [],
  }
  await assert.rejects(post(url, '/step', data))
  assert.equal((await post(url, '/step', data, session)).result, 'ok')
  await assert.rejects(
    post(
      url,
      '/step',
      { ...data, context: { items: [{ kind: 'script', id: 0, label: 'x' }] } },
      session,
    ),
  )
  await assert.rejects(
    post(url, '/step', { ...data, history: [{ op: 'exec' }] }, session),
  )
  assert.ok(!JSON.stringify(devices).includes(session))
  devices[Object.keys(devices)[0]] = 0
  await assert.rejects(post(url, '/step', data, session))
})

test('the live probe accepts only a fresh exact response to its synthetic task', async (t) => {
  const { checkReply } = require('../agent/probe')
  let mode
  const server = await listen({
    port: 0,
    devices: {},
    save() {},
    answer: async ({ goal, nonce, context, history }) => {
      assert.deepEqual(context, { items: [], snippets: [] })
      assert.deepEqual(history, [])
      const text = goal.match(/AERO_[0-9a-f]{12}$/)[0]
      return JSON.stringify({
        turn: mode === 'stale' ? 'old' : nonce,
        op: 'done',
        text: mode === 'wrong' ? 'OK' : text,
      })
    },
  })
  t.after(() => server.close())
  for (mode of ['wrong', 'stale', 'correct'])
    assert.equal(await checkReply(server), mode === 'correct')
})

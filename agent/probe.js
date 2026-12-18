// Explicit, one-shot diagnostics for the dedicated owner process only.
// Never log a session, page, prompt or response. Use an in-memory pairing.
const { randomUUID, randomBytes } = require('node:crypto')
const { post } = require('./relay')
const { parse } = require('./protocol')

async function checkReply(server) {
  const base = 'http://127.0.0.1:' + server.port
  const { session } = await post(base, '/pair', { code: server.invite() })
  const nonce = randomUUID()
  const expected = 'AERO_' + randomBytes(6).toString('hex')
  const request = {
    goal:
      'Проверка связи. Не выполняй действий. Верни op done со значением text ровно ' +
      expected,
    nonce,
    history: [],
    context: { items: [], snippets: [] },
  }
  const { result } = await post(
    base,
    '/step',
    request,
    session,
    new AbortController().signal,
  )
  const action = parse(result, nonce, [])
  return action?.op === 'done' && action.text === expected
}

function probe(finish) {
  let phase = 'loading',
    finished = false
  const complete = (status) => {
    if (finished) return
    finished = true
    clearTimeout(timer)
    finish(status)
  }
  const timer = setTimeout(() => complete(phase), 42000)
  return {
    state(value) {
      if (
        [
          'login',
          'challenge',
          'draft',
          'composer',
          'history',
          'ready',
          'send',
          'reply',
        ].includes(value)
      )
        phase = value
    },
    async run(server) {
      if (finished) return
      clearTimeout(timer)
      phase = 'pair'
      try {
        complete((await checkReply(server)) ? 'verified' : 'mismatch')
      } catch {
        complete(phase)
      }
    },
    cancel() {
      finished = true
      clearTimeout(timer)
    },
  }
}
module.exports = { probe, checkReply }

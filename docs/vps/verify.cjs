const { request } = require('../../agent/client')
const { randomUUID } = require('node:crypto')
const { parse } = require('../../agent/protocol')
async function run() {
  const check = await request('/usage', {}, AbortSignal.timeout(12000))
  if (check.status !== 200 || typeof check.usage?.hours !== 'number')
    throw Error()
  console.log('::notice::Public HTTPS and quota read verified.')
  const nonce = randomUUID()
  const expected = 'AERO_' + randomUUID().slice(0, 8)
  const response = await request(
    '/chat',
    {
      nonce,
      chat: true,
      goal: 'Верни в поле text только ' + expected,
      history: [],
      context: { items: [] },
    },
    AbortSignal.timeout(185000),
  )
  if (
    response.status !== 200 ||
    parse(response.result, nonce, [])?.text !== expected ||
    response.usage?.hours >= check.usage.hours
  )
    throw Error()
  console.log(
    '::notice::Live reply, fresh turn and usage debit verified through the browser client.',
  )
}
run().catch((err) => {
  if (err.name === 'TimeoutError' || err.code === 'ABORT_ERR')
    console.error('::error::HTTPS connection timed out.')
  if (
    [
      'ECONNREFUSED',
      'EHOSTUNREACH',
      'CERT_HAS_EXPIRED',
      'DEPTH_ZERO_SELF_SIGNED_CERT',
      'ECONNRESET',
    ].includes(err.code)
  )
    console.error('::error::' + err.code)
  console.error('::error::External chat verification failed.')
  process.exitCode = 1
})

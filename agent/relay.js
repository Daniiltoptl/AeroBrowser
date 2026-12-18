// Pair a browser once. The provider's session stays inside the owner's browser.
// The listener is loopback only. Expose it only behind authenticated HTTPS.
const http = require('node:http')
const { randomBytes, createHash } = require('node:crypto')
const { safe } = require('../navigation')
const digest = (s) => createHash('sha256').update(s).digest('hex')
const token = () => randomBytes(32).toString('hex')
const bounded = (s, max) => typeof s === 'string' && s.length <= max
function validStep({ goal, nonce, context, history }) {
  const { items, snippets = [] } = context || {}
  return (
    bounded(goal, 2000) &&
    goal.trim().length > 0 &&
    typeof nonce === 'string' &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
      nonce,
    ) &&
    Array.isArray(items) &&
    items.length <= 48 &&
    items.every(
      (item, id) =>
        item?.id === id &&
        ['field', 'button', 'link'].includes(item.kind) &&
        bounded(item.label, 100),
    ) &&
    Array.isArray(snippets) &&
    snippets.length <= 18 &&
    snippets.every((s) => bounded(s, 100)) &&
    Array.isArray(history) &&
    history.length <= 7 &&
    history.every((action) =>
      ['click', 'enter', 'scroll', 'type'].includes(action?.op),
    )
  )
}

function baseURL(url) {
  if (!safe(url)) throw Error('Проверьте адрес сервера.')
  const u = new URL(url)
  if (
    (u.protocol !== 'https:' && u.hostname !== '127.0.0.1') ||
    u.pathname !== '/' ||
    u.search
  )
    throw Error('Нужен адрес HTTPS без пути или локальный адрес 127.0.0.1.')
  return u.origin
}

function listen({ answer, devices, save, port = 47821 }) {
  let code, expires, busy
  const recent = new Map()
  const server = http.createServer(async (req, res) => {
    const reply = (status, value = {}) => {
      res.writeHead(status, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      })
      res.end(JSON.stringify(value))
    }
    if (
      req.method !== 'POST' ||
      req.headers['content-type'] !== 'application/json' ||
      req.headers.origin
    )
      return reply(403)
    if (!['/pair', '/step'].includes(req.url)) return reply(404)
    try {
      let raw = ''
      req.setEncoding('utf8')
      for await (const part of req) {
        raw += part
        if (raw.length > 24000) return reply(413)
      }
      const data = JSON.parse(raw)
      if (req.url === '/pair') {
        if (!code || data.code !== code || Date.now() > expires)
          return reply(403)
        code = null
        const session = token()
        devices[digest(session)] = Date.now() + 30 * 86400000
        save(devices)
        return reply(200, { session })
      }
      const id = digest(req.headers.authorization || '')
      if (!(devices[id] > Date.now())) return reply(401)
      if (busy) return reply(409)
      const times = (recent.get(id) || []).filter((t) => Date.now() - t < 60000)
      if (times.length >= 12) return reply(429)
      recent.set(id, [...times, Date.now()])
      if (!validStep(data)) return reply(400)
      const controller = new AbortController()
      busy = controller
      res.once('close', () => controller.abort())
      try {
        const { goal, nonce, history, context } = data
        const items = context.items.map(({ id, kind, label }) => ({
          id,
          kind,
          label,
        }))
        const steps = history.map(({ op, label, direction }) =>
          op === 'scroll'
            ? { op, direction: direction === 1 ? 1 : -1 }
            : { op, label: bounded(label, 100) ? label : '' },
        )
        const result = await answer(
          {
            goal,
            nonce,
            history: steps,
            context: { items, snippets: context.snippets },
          },
          controller.signal,
        )
        if (!controller.signal.aborted) reply(200, { result })
      } catch (e) {
        if (!controller.signal.aborted)
          reply(503, {
            message: /^[А-ЯЁ]/.test(e.message)
              ? e.message
              : 'Сервер не получил ответ чата.',
          })
      } finally {
        busy = null
      }
    } catch {
      reply(400)
    }
  })
  server.requestTimeout = 15000
  server.headersTimeout = 10000
  return new Promise((resolve, reject) => {
    server.once('error', () => reject(Error('Порт сервера занят.')))
    server.listen(port, '127.0.0.1', () =>
      resolve({
        port: server.address().port,
        invite() {
          code = token()
          expires = Date.now() + 600000
          return code
        },
        close() {
          code = null
          busy?.abort()
          server.close()
          server.closeAllConnections()
        },
      }),
    )
  })
}
async function post(base, route, payload, session, signal) {
  const response = await fetch(baseURL(base) + route, {
    method: 'POST',
    redirect: 'error',
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(105000)])
      : AbortSignal.timeout(10000),
    headers: {
      'Content-Type': 'application/json',
      ...(session ? { Authorization: session } : {}),
    },
    body: JSON.stringify(payload),
  }).catch(() => {
    throw Error('Нет связи с сервером агента.')
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok)
    throw Error(
      {
        401: 'Повторите подключение по приглашению.',
        403: 'Приглашение недействительно или уже использовано.',
        409: 'Сервер занят. Попробуйте через минуту.',
        429: 'Достигнут лимит запросов. Сделайте паузу.',
      }[response.status] ||
        String(data.message || 'Ошибка сервера').slice(0, 240),
    )
  return data
}
module.exports = { listen, baseURL, post, validStep }

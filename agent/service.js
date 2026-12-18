// Dedicated HTTPS listener. Only the TCP peer determines the quota bucket.
const https = require('node:https')
const fs = require('node:fs')
const path = require('node:path')
const { isIPv4 } = require('node:net')
const { validStep } = require('./relay')
const { quotas, cost } = require('./quota')
const { parse } = require('./protocol')

function clean(data) {
  if (!data || !validStep(data)) return
  const { goal, nonce, context, history, dialog = [], chat = false } = data
  if (
    !Array.isArray(dialog) ||
    dialog.length > 4 ||
    !dialog.every(
      (m) =>
        typeof m?.question === 'string' &&
        m.question.length <= 600 &&
        typeof m.answer === 'string' &&
        m.answer.length <= 900,
    )
  )
    return
  const textOnly = chat === true
  const files = require('./files').validateFiles(data.files)
  if (!files || (!textOnly && files.length)) return
  return {
    goal,
    nonce,
    chat: textOnly,
    files,
    dialog: dialog.map(({ question, answer }) => ({ question, answer })),
    history: textOnly
      ? []
      : history.map(({ op, label, direction }) =>
          op === 'scroll'
            ? { op, direction: direction === 1 ? 1 : -1 }
            : {
                op,
                label: typeof label === 'string' ? label.slice(0, 100) : '',
              },
        ),
    context: textOnly
      ? { items: [], snippets: [] }
      : {
          items: context.items.map(({ id, kind, label, position }) => ({
            id,
            kind,
            label,
          })),
          snippets: context.snippets || [],
        },
  }
}

function serve({ directory, answer, host = '0.0.0.0', port = 47822 }) {
  const read = (name) => fs.readFileSync(path.join(directory, name), 'utf8')
  const exempt = read('exempt').trim()
  if (!isIPv4(exempt)) throw Error('Invalid owner configuration')
  const account = quotas(directory, exempt)
  const pending = new Map()
  let previous = Promise.resolve()
  const server = https.createServer(
    {
      key: read('tls.key'),
      cert: read('tls.pem'),
      minVersion: 'TLSv1.2',
      handshakeTimeout: 8000,
    },
    async (req, res) => {
      const ip = req.socket.remoteAddress
      const reply = (status, body = {}) => {
        if (res.destroyed || res.writableEnded) return
        res.writeHead(status, {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        })
        res.end(JSON.stringify(body))
      }
      if (
        !isIPv4(ip) ||
        req.method !== 'POST' ||
        req.headers.origin ||
        req.headers['content-type'] !== 'application/json'
      )
        return reply(403)
      if (!['/chat', '/files', '/usage'].includes(req.url)) return reply(404)
      try {
        const limit = req.url === '/files' ? 5700000 : 24000
        if (Number(req.headers['content-length']) > limit) return reply(413)
        let raw = ''
        req.setEncoding('utf8')
        for await (const part of req) {
          raw += part
          if (raw.length > limit) return reply(413)
        }
        if (req.url === '/usage')
          return reply(200, { usage: account(ip).view() })
        const task = clean(JSON.parse(raw))
        if (!task && req.url !== '/files') return reply(400)
        if (!task || Boolean(task.files.length) !== (req.url === '/files'))
          return reply(422)
        if (pending.has(ip) || pending.size >= 5) return reply(409)
        const controller = new AbortController()
        const signal = controller.signal
        pending.set(ip, controller)
        const timer = setTimeout(() => {
          controller.abort()
          reply(503)
        }, 175000)
        res.once('close', () => controller.abort())
        const execute = async () => {
          if (signal.aborted || res.destroyed) return
          const meter = account(ip)
          if (!meter.charge(cost(task)))
            return reply(429, { usage: meter.view() })
          const rawAnswer = await answer(task, signal)
          const action = parse(rawAnswer, task.nonce, task.context.items)
          if (!action || (task.chat && action.op !== 'done'))
            return reply(502, { usage: meter.view() })
          meter.charge(Math.ceil((action.text?.length || 0) / 70), true)
          reply(200, {
            result: JSON.stringify({ ...action, turn: task.nonce }),
            usage: meter.view(),
          })
        }
        previous = previous
          .then(execute)
          .catch((err) => reply(err.code === 'ATTACHMENT' ? 422 : 503))
          .finally(() => {
            clearTimeout(timer)
            pending.delete(ip)
          })
      } catch {
        reply(400)
      }
    },
  )
  server.maxConnections = 96
  server.requestTimeout = 15000
  server.headersTimeout = 10000
  server.keepAliveTimeout = 3000
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, () =>
      resolve({
        port: server.address().port,
        close() {
          for (const active of pending.values()) active.abort()
          server.close()
          server.closeAllConnections()
        },
      }),
    )
  })
}
module.exports = { serve, clean }

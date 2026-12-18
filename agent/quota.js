// Weighted local estimate. The web chat does not expose token usage.
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const hour = 3600000
const windows = [
  { key: 'hours', period: 5 * hour, capacity: 800 },
  { key: 'week', period: 168 * hour, capacity: 4000 },
]
function cost({ goal, context, history, dialog = [], files = [] }) {
  return (
    20 +
    files.reduce(
      (n, f) =>
        n +
        (f.type === 'text/plain'
          ? Math.ceil(f.data.length / 180)
          : 24 + Math.ceil(f.data.length / 140000)),
      0,
    ) +
    Math.ceil(
      (goal.length +
        JSON.stringify(context).length +
        JSON.stringify(history).length) /
        100,
    ) +
    Math.ceil(JSON.stringify(dialog).length / 400)
  )
}
function quotas(directory, exempt, now = Date.now) {
  const dir = path.join(directory, 'usage')
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  const file = path.join(directory, 'usage.key')
  if (!fs.existsSync(file))
    fs.writeFileSync(file, crypto.randomBytes(32), { flag: 'wx', mode: 0o600 })
  const key = fs.readFileSync(file)
  let cleanup = 0
  return function account(ip) {
    if (exempt && ip === exempt)
      return { view: () => ({ unlimited: true }), charge: () => true }
    const time = now()
    if (time >= cleanup) {
      cleanup = time + hour
      for (const name of fs.readdirSync(dir)) {
        if (!/^[a-f0-9]{64}$/.test(name)) continue
        const p = path.join(dir, name)
        if (fs.statSync(p).mtimeMs < time - 168 * hour) fs.unlinkSync(p)
      }
    }
    const target = path.join(
      dir,
      crypto.createHmac('sha256', key).update(ip).digest('hex'),
    )
    const rows = fs.existsSync(target)
      ? JSON.parse(fs.readFileSync(target, 'utf8')).filter(
          ([at]) => at > time - 168 * hour,
        )
      : []
    function budget(w) {
      return Math.max(
        0,
        w.capacity -
          rows.reduce(
            (used, [at, n]) => used + (at > now() - w.period ? n : 0),
            0,
          ),
      )
    }
    return {
      view() {
        return Object.fromEntries(
          windows.map((w) => [
            w.key,
            Math.floor((100 * budget(w)) / w.capacity),
          ]),
        )
      },
      charge(units, completed = false) {
        if (!completed && windows.some((w) => budget(w) < units)) return false
        rows.push([now(), units])
        fs.writeFileSync(target + '.tmp', JSON.stringify(rows), { mode: 0o600 })
        fs.renameSync(target + '.tmp', target)
        return true
      },
    }
  }
}
module.exports = { quotas, cost }

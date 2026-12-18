const https = require('node:https')
const fs = require('node:fs')
const path = require('node:path')
const endpoint = {
  host: '195.179.231.14',
  port: 47822,
  servername: 'agent.aero.invalid',
  ca: fs.readFileSync(path.join(__dirname, 'service.pem')),
}
function request(route, data, signal, target = endpoint) {
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        ...target,
        method: 'POST',
        path: route,
        signal,
        headers: { 'Content-Type': 'application/json' },
      },
      (res) => {
        let raw = ''
        res.setEncoding('utf8')
        res.on('data', (part) => {
          raw += part
          if (raw.length > 20000) res.destroy(Error('Invalid response'))
        })
        res.on('error', reject)
        res.on('end', () => {
          try {
            resolve({ ...JSON.parse(raw), status: res.statusCode })
          } catch (e) {
            reject(e)
          }
        })
      },
    )
    req.on('error', reject)
    req.end(JSON.stringify(data))
  })
}
module.exports = { request }

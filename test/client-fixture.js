// Exercise the real client against a disposable pinned loopback endpoint.
const client = require('../agent/client')
const request = client.request
client.request = (route, data, signal) =>
  request(route, data, signal, {
    host: '127.0.0.1',
    port: Number(process.env.TEST_PORT),
    servername: 'agent.aero.invalid',
    ca: require('node:fs').readFileSync(process.env.TEST_CERT),
  })
require('../main')

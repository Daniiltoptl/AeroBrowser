const { spawnSync } = require('node:child_process')
const { mkdtempSync, readFileSync, writeFileSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const assert = require('node:assert/strict')

const dir = mkdtempSync(join(tmpdir(), 'aero-probe-'))
try {
  const devices = join(dir, 'aero-devices.json')
  writeFileSync(devices, 'unchanged')
  const result = spawnSync(
    require('electron'),
    [
      '--user-data-dir=' + dir,
      '--ozone-platform=headless',
      '--disable-gpu',
      'test/owner-fixture.js',
    ],
    { env: { ...process.env, AERO_OWNER_PROBE: '1' }, timeout: 28000 },
  )
  assert.ifError(result.error)
  assert.equal(result.status, 0, String(result.stderr).slice(-350))
  assert.equal(readFileSync(join(dir, 'probe-status'), 'utf8'), 'verified')
  assert.equal(readFileSync(devices, 'utf8'), 'unchanged')
  console.log(
    'Owner probe round trip OK, device registry unchanged (test chat)',
  )
} finally {
  rmSync(dir, { recursive: true, force: true })
}

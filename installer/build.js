const { execFileSync } = require('node:child_process')
const { readdirSync, writeFileSync } = require('node:fs')
const path = require('node:path')
const { version } = require('../package.json')
const dist = path.resolve(__dirname, '../dist')
const app = path.join(dist, 'Aero-win32-x64')

// Only remove files shipped with this version. Never recursively remove user data.
const cleanup = []
function visit(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name)
    const rel = path.relative(app, abs).split(path.sep).join('\\')
    if (!/^[\w.\\-]+$/.test(rel)) throw Error('Unexpected file: ' + rel)
    if (entry.isDirectory()) visit(abs)
    cleanup.push(
      (entry.isDirectory() ? 'RMDir' : 'Delete') + ' "$INSTDIR\\' + rel + '"',
    )
  }
}
visit(app)
writeFileSync(path.join(dist, 'cleanup.nsh'), cleanup.join('\n') + '\n')
for (const script of ['portable.nsi', 'setup.nsi']) {
  const mark = process.platform === 'win32' ? '/' : '-'
  execFileSync(
    'makensis',
    [mark + 'V3', mark + 'DVERSION=' + version, script],
    { cwd: __dirname, stdio: 'inherit' },
  )
}

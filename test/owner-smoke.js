const { _electron: electron } = require('playwright-core')
const assert = require('node:assert/strict')
const { mkdtempSync, readFileSync } = require('node:fs')
const { join } = require('node:path')
const { tmpdir } = require('node:os')

async function run() {
  const dir = mkdtempSync(join(tmpdir(), 'owner-'))
  const app = await electron.launch({
    args: [
      '--user-data-dir=' + dir,
      '--ozone-platform=headless',
      '--disable-gpu',
      'test/owner-fixture.js',
    ],
    chromiumSandbox: true,
    timeout: 15000,
    env: { ...process.env, AERO_OWNER_SIGNAL: '1' },
  })
  try {
    const p = await app.firstWindow()
    p.setDefaultTimeout(9000)
    const chat = (code) =>
      app.evaluate(
        ({ BrowserWindow }, js) =>
          BrowserWindow.getAllWindows()[0].contentView.children[0].webContents.executeJavaScript(
            js,
          ),
        code,
      )
    await p.waitForSelector('#origin:has-text("https://muse.ai")')
    await p.waitForSelector('#message:has-text("вход или проверку")')
    assert.ok(await p.isDisabled('#invite'))
    assert.match(readFileSync(join(dir, 'window-ready'), 'utf8'), /^\d+$/)
    assert.equal(await chat('typeof window.aero'), 'undefined')
    await chat('loggedIn()')
    await p.waitForSelector('#message:has-text("не видна")')
    assert.ok(await p.isDisabled('#invite'))
    await chat('addModel()')
    await p.waitForSelector('#invite:enabled')
    assert.equal(
      await chat("document.querySelector('select').value"),
      'Muse Ember 1.1',
    )
    await p.click('#invite')
    await p.waitForSelector('#link')
    assert.match(
      await p.inputValue('#link'),
      /^http:\/\/127\.0\.0\.1:47821\/#\w{64}$/,
    )
    await p.click('#hide')
    await p.waitForSelector('#link', { state: 'hidden' })
    await p.click('#reset')
    await p.waitForSelector('#message:has-text("вход или проверку")')
    assert.ok(await p.isDisabled('#invite'))
    console.log(
      'Owner login, origin, isolation, model selection, loopback invite and reset OK',
    )
  } finally {
    await app.close()
  }
}
run().catch((e) => {
  console.error(e)
  process.exitCode = 1
})

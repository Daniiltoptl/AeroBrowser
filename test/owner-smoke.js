const { _electron: electron } = require('playwright-core')
const assert = require('node:assert/strict')
const { mkdtempSync, readFileSync } = require('node:fs')
const { join } = require('node:path')
const { tmpdir } = require('node:os')
const { post } = require('../agent/relay')
const { randomUUID } = require('node:crypto')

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
    await p.waitForSelector('#message:has-text("черновик")')
    await p.click('#reset')
    await p.waitForTimeout(500)
    assert.equal(
      await chat("document.querySelector('textarea').value"),
      'Private draft',
    )
    assert.ok(await p.isDisabled('#invite'))
    await chat("document.querySelector('textarea').value=''")
    await p.waitForSelector('#invite:enabled', { timeout: 12000 })
    assert.equal(await chat('location.pathname'), '/thread/new')
    assert.equal(await chat('document.querySelector("select")'), null)
    assert.match(await p.innerText('#message'), /Модель выбирает сервис/)
    await p.click('#invite')
    await p.waitForSelector('#link')
    const invite = new URL(await p.inputValue('#link'))
    assert.equal(invite.origin, 'http://127.0.0.1:47821')
    const device = await post(invite.origin, '/pair', {
      code: invite.hash.slice(1),
    })
    const task = {
      goal: 'test',
      nonce: randomUUID(),
      history: [],
      context: { items: [] },
    }
    const { result } = await post(invite.origin, '/step', task, device.session)
    assert.deepEqual(JSON.parse(result), {
      turn: task.nonce,
      op: 'done',
      text: 'Reply from test chat',
    })
    await chat("document.querySelector('textarea').value='Keep this'")
    await assert.rejects(
      post(
        invite.origin,
        '/step',
        { ...task, nonce: randomUUID() },
        device.session,
      ),
      /черновик/,
    )
    assert.equal(
      await chat("document.querySelector('textarea').value"),
      'Keep this',
    )
    await chat(
      "document.querySelector('textarea').value='';sessionStorage.clear()",
    )
    await p.click('#hide')
    await p.waitForSelector('#link', { state: 'hidden' })
    await p.click('#reset')
    await p.waitForSelector('#message:has-text("вход или проверку")')
    assert.ok(await p.isDisabled('#invite'))
    console.log(
      'Owner login, draft protection, new thread, model-free pairing and chat round trip OK',
    )
  } finally {
    await app.close()
  }
}
run().catch((e) => {
  console.error(e)
  process.exitCode = 1
})

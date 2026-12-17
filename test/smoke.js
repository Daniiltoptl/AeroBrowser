const { _electron: electron } = require('playwright-core')
const { mkdtempSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const assert = require('node:assert/strict')
const http = require('node:http')
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html' })
  res.end('<title>Test ' + req.url + '</title><a href="/two">next</a>')
})
async function run() {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = 'http://127.0.0.1:' + server.address().port
  const dir = mkdtempSync(join(tmpdir(), 'aero-'))
  const args = [
    '--user-data-dir=' + dir,
    '--ozone-platform=headless',
    '--disable-gpu',
    '.',
  ]
  const app = await electron.launch({
    args,
    chromiumSandbox: true,
    timeout: 15000,
  })
  try {
    const page = await app.firstWindow()
    page.setDefaultTimeout(4000)
    page.on('pageerror', (err) => console.error(err))
    page.on('console', (m) => {
      if (m.type() === 'error') console.error(m.text())
    })
    await page.waitForSelector('.selected')
    await page.evaluate(() => document.fonts.ready)
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].setSize(1440, 900),
    )
    await page.screenshot({ path: join(tmpdir(), 'aero.png') })
    await page.click('#scene')
    assert.match(await page.innerText('#scene'), /Северное/)
    await page.click('#customize')
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].setSize(870, 610),
    )
    await page.screenshot({ path: join(tmpdir(), 'aero-small.png') })
    await page.setInputFiles('input[type=file]', 'ui/aero.png')
    await page.waitForSelector('#home[data-scene=custom]')
    await page.getByText('Удалить мой фон').click()
    await page.click('#walls button')
    await page.click('#hide')
    await page.click('#add')
    await page.fill('#label', 'Local')
    await page.fill('#url', base)
    await page.click('#edit .primary')
    await page.getByText('Local', { exact: true }).click()
    await page
      .waitForSelector('.selected:has-text("Test /")')
      .catch(async (err) => {
        console.log(await page.innerText('body'))
        throw err
      })
    const guest = (fn) =>
      app.evaluate(async ({ webContents }, fn) => {
        const wc = webContents
          .getAllWebContents()
          .find((w) => w.getURL().startsWith('http:'))
        return wc.executeJavaScript(fn, true)
      }, fn)
    assert.equal(
      await guest('typeof require + typeof window.aero'),
      'undefinedundefined',
    )
    await guest('document.querySelector("a").click()')
    await page.waitForSelector('.selected:has-text("Test /two")')
    await page.click('[data-cmd=back]')
    await page.waitForSelector('.selected span:text-is("Test /")')
    await page.click('#star')
    await page.click('[data-cmd=new]')
    await page.click('[data-panel=bookmarks]')
    await page.waitForSelector('.entry:has-text("Test /")')
    await page.click('[data-panel=history]')
    assert.equal(await page.locator('.entry').count(), 2)
    await page.click('#hide')
    // Advance the main-process clock without leaving a real tab open for minutes.
    await app.evaluate(() => {
      const now = Date.now
      Date.now = () => now() + 16 * 60000
    })
    await page.click('#scene')
    const count = () =>
      app.evaluate(
        ({ webContents }) =>
          webContents
            .getAllWebContents()
            .filter((w) => w.getURL().startsWith('http:')).length,
      )
    await page.waitForSelector('.tab:first-child[data-asleep=true]')
    assert.equal(await count(), 0)
    await page.click('.tab:first-child button:first-child')
    await page.waitForSelector('.selected span:text-is("Test /")')
    assert.equal(await count(), 1)
    await page.click('.selected button:last-child')
    await page.waitForSelector('#home')
    await page.fill('#search input', base + '/search')
    await page.press('#search input', 'Enter')
    await page.waitForSelector('.selected span:text-is("Test /search")')
    await page.fill('#address', base + '/address')
    await page.press('#address', 'Enter')
    await page.waitForSelector('.selected span:text-is("Test /address")')
    assert.equal(await page.inputValue('#address'), base + '/address')
    console.log('Aero smoke OK')
  } finally {
    await app.close()
  }
}
run()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => server.close())

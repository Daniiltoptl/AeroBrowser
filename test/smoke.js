const { _electron: electron } = require('playwright-core')
const { mkdtempSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const assert = require('node:assert/strict')
const http = require('node:http')
let requests = 0
const server = http.createServer((req, res) => {
  if (req.url !== '/favicon.ico') requests++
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
    await page.waitForSelector('#welcome')
    await page.waitForTimeout(2800)
    await page.screenshot({ path: join(tmpdir(), 'hello.png') })
    await page.waitForSelector('#welcome', { state: 'hidden' })
    await page.screenshot({ path: join(tmpdir(), 'aero.png') })
    await page.click('#scene')
    await page.waitForSelector('#home[data-scene=aurora]')
    assert.match(await page.innerText('#scene'), /Северное/)
    await page.click('#customize')
    await page.click('[data-choice=clean]')
    await page.click('[data-choice=dark]')
    await page.click('#pref-seconds')
    await page.screenshot({ path: join(tmpdir(), 'aero-modern.png') })
    await page.click('[data-choice=walls]')
    await page.click('[data-choice=Фото]')
    await page.click('#walls [data-scene=Path]')
    await page.click('[data-choice=Абстракции]')
    assert.equal(await page.locator('#walls button').count(), 4)
    await page.click('[data-choice=Рисунки]')
    await page.click('#walls [data-scene=tokyo]')
    await page.waitForSelector('#home[data-scene=tokyo]')
    await page.screenshot({ path: join(tmpdir(), 'aero-gallery.png') })
    await page.click('[data-choice=browser]')
    await page.click('#providers [data-engine="Яндекс"]')
    await page.screenshot({ path: join(tmpdir(), 'aero-browser.png') })
    await page.reload()
    await page.waitForSelector('body.modern.dark #home[data-scene=tokyo]')
    assert.equal(await page.isVisible('#welcome'), false)
    assert.match(await page.getAttribute('#engine img', 'src'), /Yandex/)
    await page.click('#engine')
    await page.click('#engines [data-engine=DuckDuckGo]')
    await page.waitForFunction(
      () => document.querySelector('#engine img').naturalWidth > 0,
    )
    assert.match(await page.getAttribute('#security img', 'src'), /DuckDuckGo/)
    await page.click('#customize')
    await page.click('[data-choice=art]')
    await page.click('[data-choice=light]')
    await page.click('#pref-seconds')
    await page.click('#replay')
    await page.waitForSelector('#welcome')
    await page.click('#welcome button')
    await page.waitForSelector('#welcome', { state: 'hidden' })
    await page.click('#customize')
    await page.click('[data-choice=walls]')
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].setSize(870, 610),
    )
    await page.screenshot({ path: join(tmpdir(), 'aero-small.png') })
    await page.setInputFiles('input[type=file]', 'ui/aero.png')
    await page.waitForSelector('#home[data-scene=custom]')
    await page.getByText('Удалить мой фон').click()
    await page.click('#walls button')
    await page.waitForSelector('#home[data-scene=sakura]')
    const total = await page.evaluate(async () => {
      const urls = Object.keys(scenes).flatMap((key) => [
        imagePath(key),
        imagePath(key, true),
      ])
      for (const url of urls) {
        const img = new Image()
        img.src = url
        await img.decode()
      }
      return urls.length
    })
    assert.equal(total, 40)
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
    await page.click('#customize')
    await page.click('[data-choice=browser]')
    await page.selectOption('#keep', '1')
    await page.waitForSelector('.tab:first-child[data-asleep=false]')
    await page.selectOption('#keep', '0')
    await page.click('#hide')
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
    await page.click('nav [data-panel=settings]')
    await page.click('[data-choice=browser]')
    await page.click('#pref-newTab')
    await page.click('#pref-history')
    await page.click('#pref-fast')
    await page.click('#hide')
    await page.click('aside [data-cmd=home]')
    await page.getByText('Local', { exact: true }).click()
    await page.waitForSelector('.selected span:text-is("Test /")')
    assert.equal(await page.locator('.tab').count(), 3)
    assert.equal(
      await page.evaluate(() => JSON.parse(localStorage.history)[0].url),
      base + '/address',
    )
    const before = requests
    // Measure click to active tab in the shell, not a network load or GPU paint.
    const timings = await page.evaluate(async () => {
      const frames = []
      const buttons = [...document.querySelectorAll('.tab button:first-child')]
      for (let i = 0; i < 30; i++) {
        const b = buttons[i % 2 === 0 ? 0 : 2]
        const start = performance.now()
        b.click()
        await new Promise((resolve, reject) => {
          const timeout = setTimeout(
            () => reject(new Error('Tab did not change')),
            2000,
          )
          const o = new MutationObserver(() => {
            if (b.parentNode.classList.contains('selected')) {
              o.disconnect()
              clearTimeout(timeout)
              resolve()
            }
          })
          o.observe(b.parentNode, {
            attributes: true,
            attributeFilter: ['class'],
          })
        })
        frames.push(performance.now() - start)
      }
      return frames.sort((a, b) => a - b)
    })
    assert.equal(requests, before)
    console.log(
      '30 switches, no page requests, median shell response (ms)',
      timings[15],
    )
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

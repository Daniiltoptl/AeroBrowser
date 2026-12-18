const { _electron: electron } = require('playwright-core')
const { mkdtempSync } = require('node:fs')
const { join } = require('node:path')
const { tmpdir } = require('node:os')
const http = require('node:http')
const assert = require('node:assert/strict')

const { serve } = require('../agent/service')
const { execFileSync } = require('node:child_process')
const { writeFileSync, rmSync } = require('node:fs')
const directory = mkdtempSync(join(tmpdir(), 'aero-service-'))
let service
const sitePage =
  '<title>Demo</title><input type="search" placeholder="Query"><button onclick="document.title=\'Submitted\'">Apply</button>'
const server = http.createServer((req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.end(req.url === '/challenge' ? '<div>CAPTCHA</div>' : sitePage)
})
async function launch() {
  const dir = mkdtempSync(join(tmpdir(), 'aero-agent-test-'))
  const app = await electron.launch({
    args: [
      '--user-data-dir=' + dir,
      '--ozone-platform=headless',
      '--disable-gpu',
      'test/client-fixture.js',
    ],
    env: {
      ...process.env,
      TEST_PORT: String(service.port),
      TEST_CERT: join(directory, 'tls.pem'),
    },
    chromiumSandbox: true,
    timeout: 15000,
  })
  const page = await app.firstWindow()
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(1300, 840),
  )
  page.setDefaultTimeout(7500)
  page.on('pageerror', (err) => console.error(err))
  await page.click('#welcome button').catch(async (err) => {
    await app.close()
    throw err
  })
  return { app, page }
}
async function run() {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = 'http://127.0.0.1:' + server.address().port
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-subj',
      '/CN=agent.aero.invalid',
      '-addext',
      'subjectAltName=DNS:agent.aero.invalid',
      '-keyout',
      'tls.key',
      '-out',
      'tls.pem',
    ],
    { cwd: directory, stdio: 'ignore' },
  )
  writeFileSync(join(directory, 'exempt'), '192.0.2.1')
  service = await serve({
    directory,
    port: 0,
    host: '127.0.0.1',
    answer: async (q) => {
      if (q.goal === 'Жди')
        await new Promise((resolve) => setTimeout(resolve, 1100))
      if (q.files.length) {
        assert.equal(q.files[0].data, 'тест')
        assert.equal(q.files[1].type, 'image/jpeg')
        return JSON.stringify({
          turn: q.nonce,
          op: 'done',
          text: 'Файлы получены',
        })
      }
      const action = q.chat
        ? { op: 'done', text: 'Ответ ' + q.dialog.length }
        : [
            { op: 'type', id: 0, text: 'Hello Aero' },
            { op: 'click', id: 1 },
            { op: 'done', text: 'Готово' },
          ][q.history.length]
      return JSON.stringify({ turn: q.nonce, ...action })
    },
  })
  const client = await launch()
  const c = client.page
  try {
    await c.click('#agent-button')
    await c.waitForSelector('#agent-usage:has-text("100%")')
    assert.equal(await c.locator('#owner, #server-invite').count(), 0)
    await c.screenshot({ path: join(tmpdir(), 'chat-start.png') })
    for (let i = 0; i < 2; i++) {
      await c.fill('#agent-goal', 'Привет')
      await c.press('#agent-goal', 'Enter')
      await c.waitForSelector('.answer:has-text("Ответ ' + i + '")')
    }
    await c.click('#hide')
    await c.click('#agent-button')
    assert.equal(await c.locator('.answer').count(), 2)
    await c.fill('#agent-goal', 'Мой черновик')
    await c.click('#agent-new')
    await c.waitForSelector('#agent-empty')
    assert.equal(await c.locator('.bubble').count(), 0)
    await c.fill('#agent-goal', 'Жди')
    await c.click('#agent-go')
    await c.waitForSelector('#agent-go[aria-label="Остановить"] rect')
    await c.click('#agent-go')
    await c.waitForSelector('#agent-status:has-text("Остановлено")')
    await c.click('#chat-toggle')
    await c.click('.thread-row button:text("Привет")')
    await c.waitForSelector('#agent-goal:enabled')
    assert.equal(await c.inputValue('#agent-goal'), 'Мой черновик')
    await c.click('#chat-toggle')
    await c.click('.thread-row button[title="Переименовать"]')
    await c.fill('.thread-row input', 'Дела')
    await c.press('.thread-row input', 'Enter')
    await c.click('#chat-toggle')
    await c.reload()
    await c.click('#agent-button')
    await c.waitForSelector('#chat-title:has-text("Дела")')
    assert.equal(await c.inputValue('#agent-goal'), 'Мой черновик')
    await c.click('#agent-new')
    await c.setInputFiles('#agent-picker', [
      { name: 'test.txt', mimeType: 'text/plain', buffer: Buffer.from('тест') },
      {
        name: 'photo.png',
        mimeType: 'image/png',
        buffer: require('node:fs').readFileSync('ui/aero.png'),
      },
    ])
    await c.waitForSelector('.file-chip img')
    await c.screenshot({ path: join(tmpdir(), 'agent-files.png') })
    await c.click('#agent-go')
    await c.waitForSelector('.answer:has-text("Файлы получены")')
    assert.equal(await c.locator('.file-chip').count(), 0)
    await c.click('#agent-site')
    await c.click('#agent-approval')
    const oldWallpaper = await c.innerText('#scene span')
    await c.fill('#agent-goal', 'Смени фон')
    await c.click('#agent-go')
    await c.waitForSelector('.answer:has-text("Сменил фон")')
    assert.notEqual(await c.innerText('#scene span'), oldWallpaper)
    await c.click('#agent-approval')
    await c.click('#hide')
    await c.fill('#address', base + '/demo')
    await c.press('#address', 'Enter')
    await c.waitForSelector('.selected:has-text("Demo")')
    await c.click('#agent-button')
    await c.click('#agent-site')
    await c.fill('#agent-goal', 'Заполни поле и нажми Apply')
    if (!(await c.inputValue('#agent-goal')))
      await c.fill('#agent-goal', 'Повтори')
    await c.click('#agent-go')
    await c.waitForSelector('#agent-status:has-text("Ввести")')
    await c.screenshot({ path: join(tmpdir(), 'agent.png') })
    const field = () =>
      client.app.evaluate(({ webContents }) =>
        webContents
          .getAllWebContents()
          .find((w) => w.getURL().endsWith('/demo'))
          .executeJavaScript('document.querySelector("input").value'),
      )
    assert.equal(await field(), '')
    await client.app.evaluate(({ webContents }) =>
      webContents
        .getAllWebContents()
        .find((w) => w.getURL().endsWith('/demo'))
        .executeJavaScript(
          'const input=document.querySelector("input"); input.replaceWith(input.cloneNode(true))',
        ),
    )
    await c.click('#agent-confirm')
    await c.waitForSelector('#agent-status:has-text("Страница изменилась")')
    assert.equal(await field(), '')
    if (!(await c.inputValue('#agent-goal')))
      await c.fill('#agent-goal', 'Повтори')
    await c.click('#agent-go')
    await c.waitForSelector('#agent-status:has-text("Ввести")')
    await c.click('#agent-go[data-running="true"]')
    await c.waitForSelector('#agent-confirm', { state: 'hidden' })
    assert.equal(await field(), '')
    if (!(await c.inputValue('#agent-goal')))
      await c.fill('#agent-goal', 'Повтори')
    await c.click('#agent-go')
    await c.waitForSelector('#agent-status:has-text("Ввести")')
    await c.click('#agent-confirm')
    await c.waitForSelector('#agent-status:has-text("Нажать")')
    assert.equal(await field(), 'Hello Aero')
    await c.click('#agent-confirm')
    await c.waitForSelector('.selected:has-text("Submitted")')
    await c.waitForSelector('.answer:has-text("Готово")')
    await c.click('#agent-approval')
    await c.fill('#agent-goal', 'Повтори автоматически')
    await c.click('#agent-go')
    await c.waitForSelector('#agent-status:has-text("Нажать")')
    await c.click('#agent-go')
    await c.fill('#address', base + '/challenge')
    await c.press('#address', 'Enter')
    await c.waitForSelector('.selected[data-kind=globe]')
    await c.click('#agent-button')
    await c.click('#agent-site')
    await c.fill('#agent-goal', 'Проверь страницу')
    if (!(await c.inputValue('#agent-goal')))
      await c.fill('#agent-goal', 'Повтори')
    await c.click('#agent-go')
    await c.waitForSelector('#agent-status:has-text("проверка человеком")')
    console.log(
      'Chat without setup, follow-up, reset, percentage, tab opt-in, type, click and CAPTCHA OK',
    )
  } finally {
    await client.app.close()
  }
}
run()
  .catch((err) => {
    console.error(err)
    process.exitCode = 1
  })
  .finally(() => {
    server.close()
    service?.close()
    rmSync(directory, { recursive: true, force: true })
  })

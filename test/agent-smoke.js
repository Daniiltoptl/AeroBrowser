const { _electron: electron } = require('playwright-core')
const { mkdtempSync } = require('node:fs')
const { join } = require('node:path')
const { tmpdir } = require('node:os')
const http = require('node:http')
const assert = require('node:assert/strict')

const chatPage = String.raw`<!doctype html><title>Test chat</title>
<button>Muse Ember 1.1</button><textarea></textarea>
<button onclick="respond()">Send</button>
<script>
function respond(){
  const el=document.querySelector('textarea')
  const q=JSON.parse(el.value.split('\n').at(-1))
  const reply=document.createElement('p')
  reply.className='assistant-message'
  const action=[{op:'type',id:0,text:'Hello Aero'},{op:'click',id:1},{op:'done',text:'Готово'}][q.history.length]
  reply.textContent=JSON.stringify({turn:q.turn,...action})
  document.body.append(reply)
  el.value=''
}
</script>`
const sitePage =
  '<title>Demo</title><input type="search" placeholder="Query"><button onclick="document.title=\'Submitted\'">Apply</button>'
const server = http.createServer((req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.end(
    req.url === '/chat'
      ? chatPage
      : req.url === '/challenge'
        ? '<div>CAPTCHA</div>'
        : sitePage,
  )
})
async function launch() {
  const dir = mkdtempSync(join(tmpdir(), 'aero-agent-test-'))
  const app = await electron.launch({
    args: [
      '--user-data-dir=' + dir,
      '--ozone-platform=headless',
      '--disable-gpu',
      '.',
    ],
    chromiumSandbox: true,
    timeout: 15000,
  })
  const page = await app.firstWindow()
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(1300, 840),
  )
  page.setDefaultTimeout(7500)
  page.on('pageerror', (err) => console.error(err))
  await page.click('#welcome button')
  return { app, page }
}
async function run() {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = 'http://127.0.0.1:' + server.address().port
  const owner = await launch()
  let client
  try {
    const p = owner.page
    await p.click('#agent-button')
    await p.click('summary')
    await p.fill('#chat-url', base + '/chat')
    await p.click('#host-open')
    await p.waitForSelector('#host-status:has-text("Выберите")')
    const webchat = owner.app.windows().find((w) => w.url() === base + '/chat')
    await webchat.fill('textarea', 'Private draft')
    await p.click('#host-invite')
    await p.waitForSelector('#host-status:has-text("пустой чат")')
    assert.equal(await p.isVisible('#host-result'), false)
    assert.equal(await webchat.inputValue('textarea'), 'Private draft')
    await webchat.fill('textarea', '')
    await p.click('#host-invite')
    await p.waitForSelector('#host-result')
    client = await launch()
    const c = client.page
    await c.fill('#address', base + '/demo')
    await c.press('#address', 'Enter')
    await c.waitForSelector('.selected:has-text("Demo")')
    await c.click('#agent-button')
    await c.fill('#server-invite', await p.inputValue('#host-result'))
    await c.click('#agent-open')
    await c.waitForSelector('#agent-status:has-text("подключено")')
    await c.fill('#agent-goal', 'Заполни поле и нажми Apply')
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
    await c.click('#agent-go')
    await c.waitForSelector('#agent-status:has-text("Ввести")')
    await c.click('#agent-stop')
    await c.waitForSelector('#agent-confirm', { state: 'hidden' })
    assert.equal(await field(), '')
    await c.click('#agent-go')
    await c.waitForSelector('#agent-status:has-text("Ввести")')
    await c.click('#agent-confirm')
    await c.waitForSelector('#agent-status:has-text("Нажать")')
    assert.equal(await field(), 'Hello Aero')
    await c.click('#agent-confirm')
    await c.waitForSelector('.selected:has-text("Submitted")')
    await c.waitForSelector('#agent-status:has-text("Готово")')
    await c.fill('#address', base + '/challenge')
    await c.press('#address', 'Enter')
    await c.waitForSelector('.selected[data-kind=globe]')
    await c.click('#agent-button')
    await c.fill('#agent-goal', 'Проверь страницу')
    await c.click('#agent-go')
    await c.waitForSelector('#agent-status:has-text("проверка человеком")')
    console.log(
      'Two-profile relay and mock chat: paired, typed, clicked, finished, stopped on CAPTCHA',
    )
  } catch (err) {
    console.error(
      'host:',
      await owner.page
        .textContent('#host-status', { timeout: 500 })
        .catch(() => '-'),
    )
    if (client)
      console.error(
        'client:',
        await client.page
          .textContent('#agent-status', { timeout: 500 })
          .catch(() => '-'),
      )
    throw err
  } finally {
    await client?.app.close()
    await owner.app.close()
  }
}
run()
  .catch((err) => {
    console.error(err)
    process.exitCode = 1
  })
  .finally(() => server.close())

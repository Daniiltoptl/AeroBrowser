const { app, session } = require('electron')
app.enableSandbox()
app.whenReady().then(() => {
  session
    .fromPartition('persist:assistant-chat')
    .protocol.handle('https', (request) => {
      if (request.url !== 'https://muse.ai/thread/new')
        return new Response('', { status: 404 })
      return new Response(
        `<!doctype html><meta charset="utf-8"><title>Fake title</title>
      <div id="login"><input type="password"></div>
      <script>
        function loggedIn(){ document.body.innerHTML='<select name="model"><option>Other</option></select><textarea aria-label="Message"></textarea><button aria-label="Send">Send</button>' }
        function addModel(){document.querySelector('select').add(new Option('Muse Ember 1.1'))}
      </script>`,
        { headers: { 'Content-Type': 'text/html' } },
      )
    })
  require('../agent/owner')()
})

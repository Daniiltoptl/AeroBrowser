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
        function composer(){
          document.body.innerHTML='<textarea aria-label="Message"></textarea><button aria-label="Send" onclick="respond()">Send</button>'
        }
        function loggedIn(){
          sessionStorage.setItem('signedIn','true')
          composer()
          history.replaceState({},'', '/thread/old')
          document.body.insertAdjacentHTML('afterbegin','<div data-message-item="true" data-message-role="assistant">Tip</div>')
          document.querySelector('textarea').value='Private draft'
        }
        function respond(){
          const editor=document.querySelector('textarea')
          const data=JSON.parse(editor.value.trim().split('\\n').at(-1))
          const answer=document.createElement('div')
          answer.dataset.messageItem='true'
          answer.dataset.messageRole='assistant'
          answer.textContent=JSON.stringify({turn:data.turn,op:'done',text:data.task.match(/AERO_[0-9a-f]{12}$/)?.[0] || 'Reply from test chat'})
          document.body.append(answer)
          editor.value=''
        }
        if(${process.env.AERO_OWNER_PROBE === '1'} || sessionStorage.getItem('signedIn')) composer()
      </script>`,
        { headers: { 'Content-Type': 'text/html' } },
      )
    })
  require('../agent/owner')()
})

function assistantSite(url) {
  const target = $('#agent-site')
  if (!target) return
  const site = url && /^https?:/.test(url) ? new URL(url).origin : 'home'
  if (target.dataset.origin === site && target.dataset.tab === String(page.id))
    return
  target.dataset.origin = site
  target.dataset.tab = page.id
  target.hidden = false
  target.setAttribute('aria-pressed', 'false')
  $('#agent-approval').hidden = true
}
function appendBubble(who, text) {
  const bubble = document.createElement('div')
  bubble.className = 'bubble ' + who
  bubble.dir = 'auto'
  bubble.textContent = text
  $('#agent-log').append(bubble)
}
function rememberMessage(who, text) {
  currentChat.messages.push({ who, text })
  appendBubble(who, text)
  $('#chat-title').textContent = chatTitle(currentChat)
  saveChat()
  $('#agent-empty').hidden = true
}
function assistantUpdate({
  message,
  state,
  turn,
  dictation,
  reply,
  thread,
  question,
}) {
  const status = $('#agent-status')
  if (!status || (thread && thread !== currentChat.id)) return
  const idle = state === 'idle'
  if (reply) {
    if (question) {
      currentChat.dialog.push({
        question: question.slice(0, 600),
        answer: message.slice(0, 900),
      })
      currentChat.dialog = currentChat.dialog.slice(-4)
    }
    rememberMessage('answer', message)
    pendingFiles.delete(currentChat.id)
  }
  status.textContent = reply ? '' : message
  status.dataset.state = state
  $('#agent-actions').hidden = state !== 'confirm'
  $('#agent-confirm').hidden = state !== 'confirm'
  $('#agent-confirm').onclick = () => {
    $('#agent-confirm').disabled = true
    send('agent-confirm', turn)
  }
  $('#agent-confirm').disabled = false
  const go = $('#agent-go')
  go.dataset.running = String(!idle)
  go.title = idle ? 'Отправить' : 'Остановить'
  go.setAttribute('aria-label', go.title)
  go.disabled = idle && !$('#agent-goal').value.trim()
  for (const control of document.querySelectorAll(
    '#agent-compose button:not(#agent-go), #agent-goal',
  ))
    control.disabled = !idle
  const goal = $('#agent-goal')
  if (dictation) {
    goal.value = (goal.value + ' ' + dictation).trim().slice(0, 2000)
    goal.oninput()
  }
  if (idle) {
    refreshAttachments()
    goal.focus()
  }
  const feed = $('#agent-feed')
  feed.scrollTop = feed.scrollHeight
}
let budget
function assistantUsage(data) {
  budget = data
  const el = $('#agent-usage')
  if (!el) return
  el.textContent = data.unlimited
    ? 'Безлимит'
    : 'Осталось · 5 ч  ' + data.hours + '%   ·   7 дней  ' + data.week + '%'
}
async function assistantPanel() {
  await threadsReady
  if (panel !== 'agent') return
  $('#body').innerHTML = `
    <div id="assistant">
      <div id="chat-bar">
        <button id="chat-toggle" title="Мои чаты" aria-expanded="false" aria-controls="chat-list">${icon('history')}<span id="chat-title"></span>${icon('down')}</button>
        <button id="agent-new" title="Новый чат" aria-label="Новый чат">${icon('edit')}</button>
        <div id="chat-list" hidden></div>
      </div>
      <div id="agent-feed">
        <div id="agent-empty">
          <img src="pilot.svg" width="96" height="96" alt="">
          <strong>Чем помочь?</strong>
          <small>Владелец сервиса видит сообщения. Не отправляй личные данные.</small>
        </div>
        <div id="agent-log" role="log" aria-label="Сообщения"></div>
        <div id="agent-status" role="status"></div>
        <div id="agent-actions" class="row" hidden>
          <button id="agent-confirm" class="primary">Разрешить</button>
        </div>
      </div>
      <fieldset id="agent-compose">
        <input type="file" multiple accept=".png,.jpg,.jpeg,.webp,.pdf,.txt,.md,.csv,.json,.log,.js,.py,.ts,.css,.html,.xml,.yaml,.yml" id="agent-picker" hidden>
        <button id="agent-approval" aria-pressed="false" hidden title="В автоматическом режиме покупки, отправка и другие чувствительные действия требуют подтверждения"></button>
        <div id="agent-files" hidden></div>
        <div id="file-warning" hidden>Файлы увидят сервис и владелец чата.</div>
        <textarea id="agent-goal" rows="1" maxlength="2000" placeholder="Напиши сообщение…" aria-label="Сообщение"></textarea>
        <div class="row">
          <button id="agent-attach" title="Прикрепить фото или файл" aria-label="Прикрепить фото или файл">${icon('plus')}</button>
          <button id="agent-site" aria-pressed="false" title="Использовать вкладку. В чат попадут названия элементов и фрагменты видимого текста." hidden>${icon('globe')}<span>Режим агента</span></button>
          <button id="agent-mic" title="Диктовка в Windows" aria-label="Диктовка"><svg viewBox="0 0 24 24"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3"/></svg></button>
          <button class="primary" id="agent-go" title="Отправить" aria-label="Отправить" disabled><svg viewBox="0 0 24 24"><path d="M12 20V4M5 11l7-7 7 7"/><rect x="5" y="5" width="14" height="14" rx="2"/></svg></button>
        </div>
      </fieldset>
      <div id="agent-usage" title="Остаток за скользящие 5 часов и 7 дней"></div>
    </div>`
  if (budget) assistantUsage(budget)
  send('agent-usage')
  $('#chat-title').textContent = chatTitle(currentChat)
  $('#chat-toggle').onclick = chatMenu
  $('#assistant').onclick = (e) => {
    if (!e.target.closest('#chat-bar') && !$('#chat-list').hidden) chatMenu()
  }
  for (const m of currentChat.messages) appendBubble(m.who, m.text)
  $('#agent-empty').hidden = currentChat.messages.length > 0
  assistantSite(page.url)
  const goal = $('#agent-goal')
  const site = $('#agent-site')
  const go = $('#agent-go')
  const feed = $('#agent-feed')
  feed.scrollTop = feed.scrollHeight
  const approval = $('#agent-approval')
  const setAuto = (on) => {
    approval.setAttribute('aria-pressed', String(on))
    approval.textContent = on ? 'Автоматически' : 'Спрашивать разрешение'
  }
  setAuto(localStorage.getItem('agent-auto') === 'true')
  approval.onclick = () => {
    const on = approval.getAttribute('aria-pressed') !== 'true'
    setAuto(on)
    localStorage.setItem('agent-auto', String(on))
  }
  site.onclick = () => {
    if (currentFiles().length)
      return notice('Для режима агента убери вложения.')
    approval.hidden = site.getAttribute('aria-pressed') === 'true'
    site.setAttribute(
      'aria-pressed',
      String(site.getAttribute('aria-pressed') !== 'true'),
    )
    goal.focus()
  }
  goal.oninput = () => {
    if (currentChat.draft !== goal.value) {
      currentChat.draft = goal.value
      saveChat()
    }
    go.disabled =
      preparingFiles.has(currentChat.id) ||
      (!goal.value.trim() && !currentFiles().length)
    goal.style.height = 'auto'
    goal.style.height = Math.min(goal.scrollHeight, 144) + 'px'
  }
  goal.value = currentChat.draft
  goal.oninput()
  setupAttachments()
  goal.focus()
  $('#agent-new').onclick = () => chooseChat(blankChat())
  go.onclick = () => {
    if (go.dataset.running === 'true') return send('agent-stop')
    const files = currentFiles()
    const text = goal.value.trim() || (files.length ? 'Опиши вложения.' : '')
    if (!text || $('#agent-compose').disabled) return
    const useSite = !site.hidden && site.getAttribute('aria-pressed') === 'true'
    if (useSite && files.length)
      return notice('Отключи вкладку для отправки файлов.')
    rememberMessage(
      'mine',
      [text, ...files.map((f) => '📎 ' + f.name)].join('\n'),
    )
    goal.value = ''
    goal.oninput()
    assistantUpdate({ message: 'Думаю…', state: 'busy' })
    send('agent-run', {
      goal: text,
      thread: currentChat.id,
      dialog: currentChat.dialog,
      files,
      site: useSite ? site.dataset.origin : '',
      auto: useSite && approval.getAttribute('aria-pressed') === 'true',
      home:
        useSite && !page.url
          ? { engine: cfg.engine, links: cfg.speed ? links : [] }
          : undefined,
      tab: page.id,
    })
  }
  goal.onkeydown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault()
      go.click()
    }
  }
  $('#agent-mic').onclick = () => {
    assistantUpdate({ message: 'Слушаю…', state: 'busy' })
    send('agent-voice', { thread: currentChat.id })
  }
}

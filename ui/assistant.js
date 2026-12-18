// Local, in-memory transcript. Never interpret site labels or replies as markup.
const conversation = []
let chatDraft = ''
function assistantSite(url) {
  const target = $('#agent-site')
  if (!target) return
  const site = url && /^https?:/.test(url) ? new URL(url).origin : ''
  if (target.dataset.origin === site && target.dataset.tab === String(page.id))
    return
  target.dataset.origin = site
  target.dataset.tab = page.id
  target.hidden = !site
  target.setAttribute('aria-pressed', 'false')
  target.querySelector('span').textContent = site ? new URL(site).hostname : ''
}
function appendBubble(who, text) {
  const bubble = document.createElement('div')
  bubble.className = 'bubble ' + who
  bubble.dir = 'auto'
  bubble.textContent = text
  $('#agent-log').append(bubble)
}
function rememberMessage(who, text) {
  conversation.push({ who, text })
  appendBubble(who, text)
  if (conversation.length > 80) {
    conversation.shift()
    $('#agent-log').firstChild.remove()
  }
  $('#agent-empty').hidden = true
}
function assistantUpdate({ message, state, turn, dictation, reply }) {
  const status = $('#agent-status')
  if (!status) return
  const idle = state === 'idle'
  if (reply) rememberMessage('answer', message)
  status.textContent = reply ? '' : message
  status.dataset.state = state
  $('#agent-actions').hidden = idle
  $('#agent-confirm').hidden = state !== 'confirm'
  $('#agent-confirm').onclick = () => {
    $('#agent-confirm').disabled = true
    send('agent-confirm', turn)
  }
  $('#agent-confirm').disabled = false
  $('#agent-compose').disabled = !idle
  const goal = $('#agent-goal')
  if (dictation) {
    goal.value = (goal.value + ' ' + dictation).trim().slice(0, 2000)
    goal.oninput()
  }
  if (idle) goal.focus()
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
function assistantPanel() {
  $('#body').innerHTML = `
    <div id="assistant">
      <div id="agent-feed">
        <div id="agent-empty">
          <img src="pilot.svg" width="96" height="96" alt="">
          <strong>Чем помочь?</strong>
          <small>Владелец сервиса видит сообщения. Не отправляй личные данные.</small>
        </div>
        <div id="agent-log" role="log" aria-label="Сообщения"></div>
        <div id="agent-status" role="status"></div>
        <div id="agent-actions" class="row" hidden>
          <button id="agent-stop">Остановить</button><button id="agent-confirm" class="primary">Разрешить</button>
        </div>
      </div>
      <fieldset id="agent-compose">
        <textarea id="agent-goal" rows="1" maxlength="2000" placeholder="Напиши сообщение…" aria-label="Сообщение"></textarea>
        <div class="row">
          <button id="agent-new" title="Новый чат" aria-label="Новый чат">${icon('plus')}</button>
          <button id="agent-site" aria-pressed="false" title="Использовать вкладку. В чат попадут названия элементов и фрагменты видимого текста." hidden>${icon('globe')}<span dir="ltr"></span></button>
          <button id="agent-mic" title="Диктовка в Windows" aria-label="Диктовка"><svg viewBox="0 0 24 24"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3"/></svg></button>
          <button class="primary" id="agent-go" title="Отправить" aria-label="Отправить" disabled><svg viewBox="0 0 24 24"><path d="M12 20V4M5 11l7-7 7 7"/></svg></button>
        </div>
      </fieldset>
      <div id="agent-usage" title="Остаток за скользящие 5 часов и 7 дней"></div>
    </div>`
  if (budget) assistantUsage(budget)
  send('agent-usage')
  for (const m of conversation) appendBubble(m.who, m.text)
  $('#agent-empty').hidden = conversation.length > 0
  assistantSite(page.url)
  const goal = $('#agent-goal')
  const site = $('#agent-site')
  const go = $('#agent-go')
  const feed = $('#agent-feed')
  feed.scrollTop = feed.scrollHeight
  site.onclick = () => {
    site.setAttribute(
      'aria-pressed',
      String(site.getAttribute('aria-pressed') !== 'true'),
    )
    goal.focus()
  }
  goal.oninput = () => {
    chatDraft = goal.value
    go.disabled = !chatDraft.trim()
    goal.style.height = 'auto'
    goal.style.height = Math.min(goal.scrollHeight, 144) + 'px'
  }
  goal.value = chatDraft
  goal.oninput()
  goal.focus()
  $('#agent-new').onclick = () => {
    conversation.length = 0
    chatDraft = ''
    send('agent-new')
    assistantPanel()
  }
  go.onclick = () => {
    const text = goal.value.trim()
    if (!text || $('#agent-compose').disabled) return
    const useSite = !site.hidden && site.getAttribute('aria-pressed') === 'true'
    rememberMessage('mine', text)
    goal.value = ''
    goal.oninput()
    assistantUpdate({ message: 'Думаю…', state: 'busy' })
    send('agent-run', {
      goal: text,
      site: useSite ? site.dataset.origin : '',
      tab: page.id,
    })
  }
  goal.onkeydown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault()
      go.click()
    }
  }
  $('#agent-stop').onclick = () => send('agent-stop')
  $('#agent-mic').onclick = () => {
    assistantUpdate({ message: 'Слушаю…', state: 'busy' })
    send('agent-voice')
  }
}

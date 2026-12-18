// Only the local shell receives this script. The chat runs in a separate session.
function assistantSite(url) {
  const target = $('#agent-site')
  if (!target) return
  const site = url ? new URL(url).origin : ''
  if (target.dataset.origin === site) return
  target.dataset.origin = site
  target.textContent = site || 'Откройте сайт в этой вкладке'
  $('#agent-go').disabled = !site
}
function assistantUpdate({ message, state, turn, dictation, connected }) {
  if (!$('#agent-status')) return
  if (connected !== undefined) {
    localStorage.setItem('agentServer', connected)
    displayServer()
  }
  $('#agent-status').textContent = message
  $('#agent-status').dataset.state = state
  $('#agent-actions').hidden = state === 'idle'
  $('#agent-confirm').hidden = state !== 'confirm'
  $('#agent-confirm').onclick = () => {
    $('#agent-confirm').disabled = true
    send('agent-confirm', turn)
  }
  $('#agent-confirm').disabled = false
  $('#agent-compose').disabled = state !== 'idle'
  $('#agent-chat').disabled = state !== 'idle'
  if (message)
    (state === 'idle'
      ? $('#agent-status')
      : $('#agent-actions')
    ).scrollIntoView({ block: 'nearest' })
  if (dictation) {
    const goal = $('#agent-goal')
    goal.value = (goal.value + ' ' + dictation).trim().slice(0, 2000)
    goal.focus()
  }
}
function displayServer() {
  const server = localStorage.getItem('agentServer')
  $('#server-invite').hidden = !!server
  $('#agent-open').textContent = server
    ? 'Отключиться'
    : 'Подключить устройство'
  $('.agent-intro small').textContent = server || 'Нужно приглашение'
}
function hostUpdate({ message, online, invite }) {
  if (!$('#host-status')) return
  $('#host-status').textContent = message
  $('#host-stop').hidden = !online
  $('#host-result').hidden = !invite
  $('#host-result').value = invite || ''
  if ($('#owner').open)
    (invite ? $('#host-result') : $('#host-status')).scrollIntoView({
      block: 'nearest',
    })
}
function assistantPanel() {
  const body = $('#body')
  body.innerHTML = `
    <div id="assistant">
      <div class="agent-intro"><i></i><div><strong>Muse Ember 1.1</strong><small>Через окно чата</small></div></div>
      <fieldset id="agent-chat">
        <input id="server-invite" type="password" placeholder="Ссылка приглашения" aria-label="Ссылка приглашения" autocomplete="off">
        <button id="agent-open"></button>
      </fieldset>
      <div id="agent-site" dir="ltr"></div>
      <fieldset id="agent-compose">
        <div class="ask">
          <textarea id="agent-goal" rows="4" maxlength="2000" placeholder="Например, найди на странице расписание" aria-label="Задача"></textarea>
          <div class="row">
            <button id="agent-mic" title="Диктовка в Windows" aria-label="Диктовка"><svg viewBox="0 0 24 24"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3"/></svg></button>
            <button class="primary" id="agent-go" disabled>Запустить</button>
          </div>
        </div>
        <label>Добавить текст страницы<input id="agent-read" type="checkbox"></label>
        <p>Владелец сервера и чат получат задание и названия видимых кнопок, ссылок и полей. Если включить текст, им также уйдут отрывки со страницы. Не используйте на сайтах с личными данными.</p>
      </fieldset>
      <div id="agent-status" role="status"></div>
      <div id="agent-actions" class="row" hidden>
        <button id="agent-stop">Остановить</button><button id="agent-confirm" class="primary">Разрешить</button>
      </div>
      <details id="owner">
        <summary>Сервер владельца</summary>
        <p>Только для владельца. Используйте отдельный профиль без личных данных, сторонних подключений и доступа к платежам. Приглашайте только доверенных людей.</p>
        <label for="chat-url">Адрес нового чата</label>
        <input id="chat-url" type="url" placeholder="https://…" autocomplete="off">
        <button id="host-open">Открыть чат ↗</button>
        <p>Войдите, выберите Muse Ember 1.1 и оставьте окно открытым. Совместимость с чатом нужно проверить.</p>
        <label for="host-base">Адрес сервера для клиентов</label>
        <input id="host-base" type="url" value="http://127.0.0.1:47821" autocomplete="off">
        <p>Для других устройств нужен HTTPS-прокси на порт 47821.</p>
        <button id="host-invite">Запустить и создать приглашение</button>
        <p id="host-status"></p>
        <input id="host-result" aria-label="Приглашение" readonly hidden>
        <button id="host-stop" hidden>Остановить сервер</button>
        <button id="host-revoke">Отозвать все приглашения и сеансы</button>
      </details>
    </div>`
  $('.agent-intro i').innerHTML = icon('spark')
  const url = $('#chat-url')
  const goal = $('#agent-goal')
  url.value = localStorage.getItem('agentChat') || 'https://muse.ai/thread/new'
  displayServer()
  $('#host-base').value =
    localStorage.getItem('hostBase') || 'http://127.0.0.1:47821'
  $('#host-result').onclick = (e) => e.target.select()
  $('#host-invite').onclick = () => {
    const base = $('#host-base').value.trim()
    if (URL.canParse(base))
      localStorage.setItem('hostBase', new URL(base).origin)
    send('host-invite', base)
  }
  $('#host-stop').onclick = () => send('host-stop')
  $('#host-revoke').onclick = () => {
    if (confirm('Отключить все устройства и остановить сервер?'))
      send('host-revoke')
  }
  send('host-status')
  assistantSite(page.url)
  $('#agent-open').onclick = () => {
    const server = localStorage.getItem('agentServer')
    if (server) return send('agent-disconnect', server)
    const invite = $('#server-invite')
    if (!invite.value.trim()) return invite.focus()
    assistantUpdate({ message: 'Подключаюсь…', state: 'busy' })
    send('agent-pair', invite.value.trim())
    invite.value = ''
  }
  $('#host-open').onclick = () => {
    const link = url.value.trim()
    if (
      !URL.canParse(link) ||
      new URL(link).username ||
      new URL(link).password ||
      !(
        link.startsWith('https://') || /^http:\/\/127\.0\.0\.1:\d+\//.test(link)
      )
    ) {
      return assistantUpdate({
        message: 'Введите публичный HTTPS-адрес чата.',
        state: 'idle',
      })
    }
    const u = new URL(link)
    u.hash = ''
    u.search = ''
    url.value = u.href
    localStorage.setItem('agentChat', url.value)
    send('host-open', url.value)
  }
  $('#agent-go').onclick = () => {
    if (!localStorage.getItem('agentServer')) return $('#server-invite').focus()
    if (!goal.value.trim()) return goal.focus()
    assistantUpdate({ message: 'Проверяю вкладку…', state: 'busy' })
    send('agent-run', {
      goal: goal.value,
      site: $('#agent-site').dataset.origin,
      url: localStorage.getItem('agentServer') || '',
      readText: $('#agent-read').checked,
    })
  }
  $('#agent-stop').onclick = () => {
    send('agent-stop')
    assistantUpdate({ message: 'Остановлено', state: 'idle' })
  }
  $('#agent-mic').onclick = () => {
    assistantUpdate({
      message: 'Слушаю… После диктовки проверьте текст.',
      state: 'busy',
    })
    send('agent-voice')
  }
}

const el = (id) => document.getElementById(id)
const send = (cmd) => window.aero.send(cmd)
el('reset').onclick = () => send('host-reset')
el('invite').onclick = () => send('host-invite')
el('stop').onclick = () => {
  if (confirm('Отозвать все приглашения и отключить устройства?'))
    send('host-revoke')
}
el('link').onclick = (e) => e.target.select()
el('hide').onclick = () => send('host-hide')
window.aero.listen((type, data) => {
  if (type === 'origin') {
    el('origin').textContent = data
    return
  }
  if (type !== 'host') return
  el('state').textContent = data.online
    ? data.service
      ? 'Aero Agent · Онлайн'
      : 'Веб-чат · Локальный сервер включён'
    : 'Веб-чат · Подключение'
  el('message').textContent = data.message
  el('invite').hidden = !!data.service
  el('stop').hidden = !!data.service || !data.online
  el('invite').disabled = !data.online
  el('result').hidden = !data.invite
  el('link').value = data.invite || ''
  if (data.invite) el('link').select()
})

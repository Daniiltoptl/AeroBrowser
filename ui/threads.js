// Private to the browser shell. Only text and attachment names are stored.
const threads = new Map()
let currentChat, chatDB
function blankChat() {
  return {
    id: crypto.randomUUID(),
    title: '',
    draft: '',
    messages: [],
    dialog: [],
    updated: Date.now(),
  }
}
const threadsReady = new Promise((resolve, reject) => {
  const open = indexedDB.open('aero-conversations', 1)
  open.onupgradeneeded = () =>
    open.result.createObjectStore('threads', { keyPath: 'id' })
  open.onerror = () => reject(open.error)
  open.onsuccess = () => {
    chatDB = open.result
    const list = chatDB.transaction('threads').objectStore('threads').getAll()
    list.onerror = () => reject(list.error)
    list.onsuccess = () => {
      for (const chat of list.result) threads.set(chat.id, chat)
      resolve()
    }
  }
})
  .catch(() => {
    chatDB = null
  })
  .then(() => {
    currentChat =
      threads.get(localStorage.getItem('active-chat')) ||
      recentChats()[0] ||
      blankChat()
    threads.set(currentChat.id, currentChat)
  })
function recentChats() {
  return [...threads.values()].sort((a, b) => b.updated - a.updated)
}
function writeChat(chat, remove = false) {
  if (!chatDB) return
  const tx = chatDB.transaction('threads', 'readwrite')
  tx.onabort = () => notice('Не удалось сохранить историю чата.')
  const store = tx.objectStore('threads')
  if (remove) store.delete(chat.id)
  else store.put(chat)
}
function saveChat() {
  currentChat.updated = Date.now()
  localStorage.setItem('active-chat', currentChat.id)
  writeChat(currentChat)
}
function chatTitle(chat) {
  return (
    chat.title ||
    chat.messages[0]?.text.replace(/\s+/g, ' ').slice(0, 60) ||
    'Новый чат'
  )
}
function chooseChat(chat) {
  if (chat !== currentChat) {
    send('agent-stop')
    threads.set(chat.id, chat)
    currentChat = chat
    saveChat()
  }
  assistantPanel()
}
function chatMenu() {
  const menu = $('#chat-list')
  const toggle = $('#chat-toggle')
  menu.hidden = !menu.hidden
  toggle.setAttribute('aria-expanded', String(!menu.hidden))
  if (menu.hidden) return
  menu.replaceChildren()
  for (const chat of recentChats()) {
    const row = document.createElement('div')
    row.className = 'thread-row'
    row.classList.toggle('selected-chat', chat === currentChat)
    const pick = document.createElement('button')
    pick.textContent = pick.title = chatTitle(chat)
    pick.onclick = () => chooseChat(chat)
    const rename = document.createElement('button')
    rename.title = 'Переименовать'
    rename.innerHTML = icon('edit')
    rename.onclick = () => {
      const input = document.createElement('input')
      input.value = chatTitle(chat)
      input.maxLength = 60
      input.setAttribute('aria-label', 'Название чата')
      pick.replaceWith(input)
      rename.disabled = true
      let cancel = false
      input.onkeydown = (e) => {
        if (e.key === 'Escape' || e.key === 'Enter') {
          e.preventDefault()
          cancel = e.key === 'Escape'
          input.blur()
        }
      }
      input.onblur = () => {
        if (!cancel && input.value.trim()) {
          chat.title = input.value.trim()
          writeChat(chat)
          pick.textContent = pick.title = chat.title
          if (chat === currentChat) $('#chat-title').textContent = chat.title
        }
        input.replaceWith(pick)
        rename.disabled = false
      }
      input.select()
    }
    const del = document.createElement('button')
    del.title = 'Удалить чат'
    del.innerHTML = icon('x')
    del.onclick = () => {
      if (!confirm('Удалить чат «' + chatTitle(chat) + '» с этого устройства?'))
        return
      threads.delete(chat.id)
      pendingFiles.delete(chat.id)
      writeChat(chat, true)
      if (currentChat === chat) chooseChat(recentChats()[0] || blankChat())
      else row.remove()
    }
    row.append(pick, rename, del)
    menu.append(row)
  }
}

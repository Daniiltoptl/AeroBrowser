// Keep unsent bytes in this window only. No local paths are exposed.
const pendingFiles = new Map()
const preparingFiles = new Set()
const currentFiles = () => pendingFiles.get(currentChat.id) || []
function refreshAttachments() {
  const tray = $('#agent-files')
  if (!tray) return
  tray.replaceChildren()
  const files = currentFiles()
  files.forEach((file, index) => {
    const tile = document.createElement('button')
    tile.className = 'file-chip'
    tile.title = 'Убрать ' + file.name
    if (file.type.startsWith('image/')) {
      const img = document.createElement('img')
      img.src = 'data:' + file.type + ';base64,' + file.data
      img.alt = ''
      tile.append(img)
    }
    const label = document.createElement('span')
    label.textContent = file.name
    tile.append(label)
    tile.insertAdjacentHTML('beforeend', icon('x'))
    tile.onclick = () => {
      files.splice(index, 1)
      refreshAttachments()
    }
    tray.append(tile)
  })
  tray.hidden = !files.length
  $('#file-warning').hidden = !files.length
  const busy = preparingFiles.has(currentChat.id)
  $('#agent-attach').disabled = busy || files.length >= 3
  $('#agent-go').disabled =
    busy || (!files.length && !$('#agent-goal').value.trim())
}
async function prepareFile(file) {
  const name = file.name
    .replace(/[\\/\x00-\x1f\u202a-\u202e]/g, '_')
    .slice(-120)
  if (!file.size || file.size > 12 * 1024 * 1024)
    throw Error('Выбери непустой файл до 12 МБ.')
  if (/\.(jpe?g|png|webp)$/i.test(name)) {
    const image = await createImageBitmap(file)
    const scale = Math.min(1, 1600 / Math.max(image.width, image.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    image.close()
    return {
      name: name.replace(/\.[^.]+$/, '.jpg'),
      type: 'image/jpeg',
      data: canvas.toDataURL('image/jpeg', 0.9).split(',')[1],
    }
  }
  if (/\.pdf$/i.test(name)) {
    if (
      file.size > 4 * 1024 * 1024 ||
      (await file.slice(0, 5).text()) !== '%PDF-'
    )
      throw Error('Нужен PDF до 4 МБ.')
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result.split(',')[1])
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(file)
    })
    return { name, type: 'application/pdf', data }
  }
  if (!/\.(txt|md|csv|json|log|js|py|ts|css|html|xml|ya?ml)$/i.test(name))
    throw Error('Выбери фото, PDF или текстовый файл.')
  if (file.size > 48000) throw Error('Для текста доступно до 12 000 символов.')
  const data = new TextDecoder('utf-8', { fatal: true }).decode(
    await file.arrayBuffer(),
  )
  if (!data.trim() || data.includes('\0')) throw Error('Нужен текст в UTF-8.')
  return { name, type: 'text/plain', data }
}
async function attachFiles(list) {
  const id = currentChat.id
  if (
    !list.length ||
    preparingFiles.has(id) ||
    $('#agent-go').dataset.running === 'true'
  )
    return
  const files = currentFiles()
  preparingFiles.add(id)
  refreshAttachments()
  try {
    if (list.length + files.length > 3) throw Error('До трёх вложений за раз.')
    const next = files.slice()
    for (const file of list) next.push(await prepareFile(file))
    if (
      next
        .filter((f) => f.type === 'text/plain')
        .reduce((n, f) => n + f.data.length, 0) > 12000
    )
      throw Error('В текстовых файлах больше 12 000 символов.')
    if (
      next
        .filter((f) => f.type !== 'text/plain')
        .reduce((n, f) => n + f.data.length, 0) > 5592408
    )
      throw Error('Размер вложений больше 4 МБ.')
    if (threads.has(id)) pendingFiles.set(id, next)
  } catch (e) {
    notice(/^[А-ЯЁ]/.test(e.message) ? e.message : 'Не удалось прочитать файл.')
  } finally {
    preparingFiles.delete(id)
    if (currentChat.id === id && panel === 'agent') refreshAttachments()
  }
}
function setupAttachments() {
  const picker = $('#agent-picker')
  $('#agent-attach').onclick = () => picker.click()
  picker.onchange = () => {
    attachFiles([...picker.files])
    picker.value = ''
  }
  $('#agent-goal').onpaste = (e) => {
    if (e.clipboardData.files.length) {
      e.preventDefault()
      attachFiles([...e.clipboardData.files])
    }
  }
  $('#assistant').ondragover = (e) => e.preventDefault()
  $('#assistant').ondrop = (e) => {
    e.preventDefault()
    attachFiles([...e.dataTransfer.files])
  }
  refreshAttachments()
}

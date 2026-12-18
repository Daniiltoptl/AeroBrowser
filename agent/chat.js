// Adapter for regular web chat pages. No network API calls, storage reads or injected credentials.
async function chatOperation({ op, text, turn, origin, uploads = [] }) {
  if (location.origin !== origin)
    return { error: 'Вернитесь в чат на выбранном сайте.' }
  const visible = (e) =>
    e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
    e.getBoundingClientRect().height > 0
  const challenge = [
    ...document.querySelectorAll('iframe,[data-sitekey],[class*=captcha]'),
  ].some(
    (el) =>
      visible(el) &&
      /captcha|turnstile/i.test([el.title, el.src, el.className].join(' ')),
  )
  if (
    challenge ||
    [...document.querySelectorAll('input[type=password]')].some(visible)
  )
    return {
      reason: 'challenge',
      error: 'Откройте чат и завершите вход или проверку вручную.',
    }
  const item = '[data-message-item="true"][data-message-role]'
  const isMuse = origin === 'https://muse.ai'
  if (op === 'read') {
    if (document.querySelector('[data-testid="hatch-inline-approval-card"]'))
      return { error: 'Чат запросил разрешение. Проверьте окно владельца.' }
    if (
      [
        ...document.querySelectorAll(
          '[data-hatch-composer-action="stop"] button,button[aria-label="Stop"],button[aria-label="Stop task"]',
        ),
      ].some(visible)
    )
      return { line: '' }
    // Match only a newly generated single JSON object, never a previously displayed answer.
    const replies = [
      ...document.querySelectorAll(
        '[data-message-item="true"][data-message-role="assistant"],[data-message-author-role="assistant"],[data-role="assistant"],.assistant-message',
      ),
    ]
    if (isMuse && !replies.length) return { line: '' }
    const output = (replies.at(-1) || document.body).innerText.slice(-75000)
    const lines = output.split('\n').reverse()
    const line = lines.find(
      (s) =>
        s.trim().startsWith('{') &&
        s.trim().endsWith('}') &&
        s.includes(turn) &&
        s.includes('"op"'),
    )
    return { line: line || '' }
  }
  const hasHistory = () =>
    !!document.querySelector(
      item +
        ', [data-message-author-role],[data-role="assistant"],.assistant-message',
    )
  const newThread = () =>
    !isMuse || /^\/thread\/new\/?$/.test(location.pathname)
  const blocked = () =>
    [
      ...document.querySelectorAll(
        'input[type=email],input[autocomplete=username],input[autocomplete="one-time-code"],input[aria-label="Mobile number or email" i],button,[role=button]',
      ),
    ].some(
      (el) =>
        visible(el) &&
        (el.tagName === 'INPUT' ||
          /^(log in|sign in|sign up|войти|вход)$/i.test(
            (el.ariaLabel || el.innerText || '').trim(),
          )),
    )
  if (isMuse && blocked())
    return {
      ok: false,
      reason: 'login',
      error: 'Войдите в аккаунт в окне чата.',
    }
  const editors = [
    ...document.querySelectorAll('textarea,[contenteditable=true]'),
  ].filter(
    (el) =>
      visible(el) &&
      !el.readOnly &&
      !el.disabled &&
      !el.closest('form:has(input[type=password])'),
  )
  const preferred = editors.filter((el) =>
    el.matches(
      '[aria-label="Message" i],[placeholder="Message" i],[aria-label="Сообщение" i],[placeholder="Сообщение" i],[aria-label="Повідомлення" i],[placeholder="Повідомлення" i]',
    ),
  )
  // Never read a draft into the main process. Never submit to an existing conversation.
  const draft = (el) => !!(el.value ?? el.innerText).trim()
  if (
    editors.some(draft) ||
    [...document.querySelectorAll('input[type=file]')].some(
      (el) => el.files?.length,
    )
  ) {
    return {
      ok: false,
      reason: 'draft',
      error: 'В чате есть черновик. Сохраните его и очистите поле.',
    }
  }
  const fields = isMuse ? preferred : editors
  if (fields.length !== 1) {
    return {
      ok: false,
      reason: 'composer',
      error: 'Откройте чат с пустым полем сообщения.',
    }
  }
  const editor = fields[0]
  if (op === 'guard') return { ok: true }
  if (hasHistory() || !newThread()) {
    return {
      ok: false,
      reason: 'history',
      error: 'Откройте новый чат без предыдущих сообщений.',
    }
  }
  // The hosted web chat chooses its own model and has no model picker.
  // For other configured providers require an explicit chat composer or send control.
  if (
    !isMuse &&
    !preferred.length &&
    ![...document.querySelectorAll('button,[role=button]')].some(
      (el) =>
        visible(el) &&
        /^(send(-button| message| prompt)?|отправить( сообщение)?|submit prompt)$/i.test(
          (
            el.ariaLabel ||
            el.title ||
            el.innerText ||
            el.dataset.testid ||
            ''
          ).trim(),
        ),
    )
  )
    return {
      ok: false,
      reason: 'composer',
      error: 'Не найдено поле веб-чата с кнопкой отправки.',
    }
  if (op === 'ready') return { ok: true }
  if (op !== 'send') return { error: 'Команда чата не поддерживается.' }
  editor.focus()
  if (uploads.length) {
    const transfer = new DataTransfer()
    for (const { data, name, type } of uploads) {
      const bytes = Uint8Array.fromBase64(data)
      transfer.items.add(new File([bytes], name, { type }))
    }
    const oldImages = new Set(document.querySelectorAll('img'))
    const removed = () =>
      [...document.querySelectorAll('button,[role=button]')].filter(
        (el) =>
          visible(el) &&
          /remove (attachment|file|image)|удалить (файл|фото|вложение)/i.test(
            el.ariaLabel || el.title || '',
          ),
      ).length
    const before = removed()
    const failed = {
      attachment: true,
      error: 'Не удалось прикрепить файл к чату.',
    }
    if (before) return failed
    const accepted = !editor.dispatchEvent(
      new ClipboardEvent('paste', {
        clipboardData: transfer,
        bubbles: true,
        cancelable: true,
        composed: true,
      }),
    )
    if (!accepted) {
      const candidates = [
        ...document.querySelectorAll('input[type=file]'),
      ].filter(
        (e) =>
          !e.disabled &&
          (!e.accept ||
            e.accept.includes('application/pdf') ||
            e.accept.includes('*/*')) &&
          (e.multiple || uploads.length === 1),
      )
      if (candidates.length !== 1) return failed
      const input = candidates[0]
      input.files = transfer.files
      input.dispatchEvent(new Event('change', { bubbles: true }))
    }
    let ready = false
    for (let i = 0; i < 80; i++) {
      await new Promise((r) => setTimeout(r, 250))
      if (
        !editor.isConnected ||
        draft(editor) ||
        hasHistory() ||
        !newThread() ||
        blocked()
      )
        return failed
      const images = [...document.querySelectorAll('img')].filter(
        (e) => !oldImages.has(e) && visible(e) && e.complete && e.naturalWidth,
      ).length
      const pdf = uploads.filter((f) => f.type === 'application/pdf')
      const named = pdf.every((f) => document.body.innerText.includes(f.name))
      const loading = [
        ...document.querySelectorAll('[role=progressbar],[aria-busy=true]'),
      ].some(visible)
      if (
        !loading &&
        (removed() >= uploads.length ||
          (named && images >= uploads.length - pdf.length))
      ) {
        if (ready) break
        ready = true
      } else ready = false
      if (i === 79) return failed
    }
  }
  if (editor.tagName === 'TEXTAREA') {
    Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      'value',
    ).set.call(editor, text)
    editor.dispatchEvent(new Event('input', { bubbles: true }))
  } else if (!document.execCommand('insertText', false, text)) {
    return { error: 'Не удалось вставить текст в чат.' }
  }
  return new Promise((resolve) =>
    setTimeout(
      () => {
        if (
          location.origin !== origin ||
          !editor.isConnected ||
          hasHistory() ||
          !newThread() ||
          (isMuse && blocked()) ||
          (editor.value ?? editor.innerText).trim() !== text.trim()
        )
          return resolve({ error: 'Чат не принял текст. Проверьте окно чата.' })
        const container = editor.closest('form') || document
        const senders = [
          ...container.querySelectorAll('button,[role=button]'),
        ].filter(
          (el) =>
            visible(el) &&
            !el.disabled &&
            el.ariaDisabled !== 'true' &&
            /^(send(-button| message| prompt)?|отправить( сообщение)?|submit prompt)$/i.test(
              (
                el.ariaLabel ||
                el.title ||
                el.innerText ||
                el.dataset.testid ||
                ''
              ).trim(),
            ),
        )
        if (senders.length !== 1)
          return resolve({
            error:
              'Кнопка отправки не найдена. Удалите оставшийся черновик в чате.',
          })
        senders[0].click()
        resolve({ ok: true })
      },
      uploads.length ? 650 : 150,
    ),
  )
}
module.exports = chatOperation

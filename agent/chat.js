// Adapter for regular web chat pages. No network API calls, storage reads or injected credentials.
function chatOperation({ op, text, turn, origin }) {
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
    return { error: 'Откройте чат и завершите вход или проверку вручную.' }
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
    const output = (replies.at(-1) || document.body).innerText.slice(-12000)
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
  if (
    document.querySelector(
      item +
        ', [data-message-author-role],[data-role="assistant"],.assistant-message',
    )
  )
    return { error: 'Откройте новый чат без предыдущих сообщений.' }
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
      '[aria-label="Message" i],[placeholder="Message" i],[aria-label="Сообщение" i]',
    ),
  )
  if (preferred.length === 1 && isMuse)
    editors.splice(0, editors.length, preferred[0])
  if (op === 'ready' || op === 'prepare') {
    if (editors.length !== 1) return { ok: false, reason: 'login' }
    if ((editors[0].value ?? editors[0].innerText).trim())
      return { ok: false, reason: 'draft' }
  }
  const exactModel = /(?:^|\s)(?:muse[\s-]*)?ember[\s-]*1[.]1(?:$|\s|[·,])/i
  const models = [
    ...document.querySelectorAll(
      'select,button,[role=combobox],[role=radio][aria-checked=true],[data-model]',
    ),
  ].filter(
    (el) =>
      visible(el) &&
      !el.closest(
        '[role=listbox],[role=menu],[role=option],[aria-selected=false],[aria-checked=false]',
      ),
  )
  const matches = (el) =>
    exactModel.test(
      el.tagName === 'SELECT'
        ? el.selectedOptions[0]?.textContent?.trim() || ''
        : [el.innerText, el.ariaLabel, el.dataset.model]
            .filter(Boolean)
            .join(' ')
            .trim(),
    )
  if (!models.some(matches)) {
    // Only change a labelled model select on the configured chat. No arbitrary clicks.
    if (op === 'prepare' && (isMuse || location.hostname === '127.0.0.1')) {
      const options = models
        .filter(
          (el) =>
            el.tagName === 'SELECT' &&
            !el.disabled &&
            !el.multiple &&
            /model|модел/i.test(
              [el.ariaLabel, el.name, el.id, el.labels?.[0]?.innerText].join(
                ' ',
              ),
            ),
        )
        .flatMap((el) =>
          [...el.options].filter(
            (opt) =>
              !opt.disabled &&
              /^(muse[\s-]+)?ember[\s-]+1[.]1$/i.test(opt.textContent.trim()),
          ),
        )
      if (options.length === 1) {
        const select = options[0].closest('select')
        select.selectedIndex = options[0].index
        for (const type of ['input', 'change'])
          select.dispatchEvent(new Event(type, { bubbles: true }))
        return { ok: false, reason: 'selecting' }
      }
    }
    return op === 'send'
      ? { error: 'В окне чата выберите Muse Ember 1.1.' }
      : { ok: false, reason: 'model' }
  }
  if (op === 'ready' || op === 'prepare') return { ok: true }
  if (editors.length !== 1)
    return {
      error:
        'Не удалось однозначно найти поле сообщения. Откройте обычный текстовый чат.',
    }
  const editor = editors[0]
  if ((editor.value ?? editor.innerText).trim())
    return { error: 'В чате уже есть черновик. Сохраните его и очистите поле.' }
  editor.focus()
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
    setTimeout(() => {
      if (
        location.origin !== origin ||
        !editor.isConnected ||
        !(editor.value ?? editor.innerText).includes(turn)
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
    }, 180),
  )
}
module.exports = chatOperation

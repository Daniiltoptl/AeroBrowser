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
  if (op === 'read') {
    // Match only a newly generated single JSON object, never a previously displayed answer.
    const replies = [
      ...document.querySelectorAll(
        '[data-message-author-role="assistant"],[data-role="assistant"],.assistant-message',
      ),
    ]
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
      '[data-message-author-role],[data-role="assistant"],.assistant-message',
    )
  )
    return { error: 'Нужен пустой чат без предыдущих сообщений.' }
  const models = [
    ...document.querySelectorAll(
      'select,button,[role=combobox],[role=radio][aria-checked=true],header,[data-model]',
    ),
  ]
  if (
    !models.some(
      (el) =>
        visible(el) &&
        /(?:muse[\s-]*)?ember[\s-]*1[.]1\b(?!\.\d)/i.test(
          el.tagName === 'SELECT'
            ? el.selectedOptions[0]?.textContent
            : [el.innerText, el.ariaLabel, el.dataset.model].join(' '),
        ),
    )
  )
    return op === 'ready'
      ? { ok: false }
      : {
          error:
            'В окне чата выберите Muse Ember 1.1. Aero не видит название модели в переключателе.',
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
  if (op === 'ready')
    return {
      ok:
        editors.length === 1 &&
        !(editors[0].value ?? editors[0].innerText).trim(),
    }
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

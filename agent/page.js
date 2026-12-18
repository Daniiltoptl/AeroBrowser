// Runs in an isolated world in the target tab. Never return field values, HTML or cookies.
function pageOperation(request) {
  const visible = (el) => {
    const r = el.getBoundingClientRect()
    return (
      r.width > 1 &&
      r.height > 1 &&
      r.bottom > 0 &&
      r.right > 0 &&
      r.top < innerHeight &&
      r.left < innerWidth &&
      el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
    )
  }
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim().slice(0, 100)
  const challenge =
    /captcha|turnstile|verify (you are|that you are) human|проверка безопасности|подтвердите,? что вы|я не робот|капч[ауи]/i
  const restricted =
    /pass(word|code)?|token|secret|otp|credit|card|cvc|cvv|парол|код подтверждения|номер карт|пин.код/i
  if (
    [
      ...document.querySelectorAll(
        'iframe,[class*="captcha"],[id*="captcha"],[data-sitekey]',
      ),
    ].some(
      (el) =>
        visible(el) &&
        challenge.test([el.src, el.id, el.className, el.title].join(' ')),
    ) ||
    challenge.test(document.body.innerText.slice(0, 8000))
  )
    return {
      error:
        'Нужна проверка человеком. Пройдите её сами и запустите задачу снова.',
    }
  if (
    [
      ...document.querySelectorAll(
        'input[type=password],input[autocomplete^="cc-"],input[autocomplete="one-time-code"]',
      ),
    ].some(visible)
  )
    return {
      error: 'Вход, коды и платёжные данные остаются под вашим управлением.',
    }

  function describe(el) {
    if (
      !el?.isConnected ||
      !visible(el) ||
      el.disabled ||
      el.closest('[inert],[aria-disabled=true]')
    )
      return null
    const kind = el.matches('input,textarea')
      ? 'field'
      : el.matches('a[href]')
        ? 'link'
        : 'button'
    const label = clean(
      el.getAttribute('aria-label') ||
        (el.getAttribute('aria-labelledby') || '')
          .split(' ')
          .map((id) => document.getElementById(id)?.innerText)
          .join(' ')
          .trim() ||
        el.placeholder ||
        el.labels?.[0]?.innerText ||
        el.innerText ||
        el.title ||
        el.querySelector('img')?.alt ||
        el.name,
    )
    if (
      !label ||
      restricted.test([label, el.name, el.autocomplete, el.id].join(' ')) ||
      challenge.test(label)
    )
      return null
    if (
      kind === 'field' &&
      (el.readOnly || !['text', 'search', 'textarea'].includes(el.type))
    )
      return null
    if (
      kind === 'link' &&
      (el.origin !== location.origin ||
        (el.target && el.target !== '_self') ||
        el.hasAttribute('download'))
    )
      return null
    const r = el.getBoundingClientRect()
    const x = (Math.max(0, r.left) + Math.min(innerWidth, r.right)) / 2
    const y = (Math.max(0, r.top) + Math.min(innerHeight, r.bottom)) / 2
    if (!el.contains(document.elementFromPoint(x, y))) return null
    const sensitive =
      /удал|заказ|купить|оплат|платеж|платёж|отправ|подпис|опублик|разреш|войти|профил|настрой|аккаунт|отмен|подтвер|сохран|выход|скач|передат|перевести|delete|pay|order|buy|submit|post|send|publish|subscribe|sign.?in|logout|account|profile|setting|confirm|accept|save|remove|cancel|download|transfer|checkout|purchase|consent/i
    const search =
      el.type === 'search' ||
      !!el.closest('[role=search]') ||
      /^(поиск|search|найти|query)($|\s)/i.test(label)
    const form = el.form
    const safeForm =
      !form ||
      ((form.method || 'get').toLowerCase() === 'get' &&
        new URL(form.action || location.href).origin === location.origin)
    const normalButton =
      /^(показать|открыть|развернуть|далее|назад|ещё|следующ|предыдущ|искать|найти|поиск|фильтр|сортир|next|previous|show|more|filter|search|expand|open|sort)/i.test(
        label,
      )
    const auto =
      !sensitive.test(
        [
          label,
          el.name,
          el.id,
          el.getAttribute('href'),
          form?.getAttribute('action'),
        ].join(' '),
      ) &&
      safeForm &&
      (kind === 'field'
        ? search
        : kind === 'link' ||
          (normalButton && (!form || search || el.type === 'button')))
    return { kind, label, x, y, auto, search }
  }
  if (request.op === 'read') {
    const refs = []
    const items = []
    for (const el of document.querySelectorAll(
      'a[href],button,[role="button"],input,textarea',
    )) {
      const d = describe(el)
      if (!d) continue
      items.push({
        id: refs.length,
        kind: d.kind,
        label: d.label,
        auto: d.auto,
        position: [
          Math.round((d.x * 100) / innerWidth),
          Math.round((d.y * 100) / innerHeight),
        ],
      })
      refs.push({ el, href: el.href, kind: d.kind, label: d.label })
      if (refs.length === 48) break
    }
    globalThis.aeroRefs = { refs, nonce: request.nonce }
    const snippets = [
      'Экран ' +
        (Math.floor(scrollY / innerHeight) + 1) +
        ' из ' +
        Math.max(
          1,
          Math.ceil(document.documentElement.scrollHeight / innerHeight),
        ),
    ]
    if (request.readText) {
      for (const el of document.querySelectorAll(
        'h1,h2,h3,h4,p,li,article > header,main th,main td,[role=heading],[role=status]',
      )) {
        if (
          !visible(el) ||
          el.closest('form,[contenteditable]') ||
          el.querySelector('input,textarea,[contenteditable]')
        )
          continue
        const str = clean(el.innerText)
        if (str && !restricted.test(str)) snippets.push(str)
        if (snippets.length >= 18) break
      }
    }
    return { items, snippets }
  }
  const known = globalThis.aeroRefs
  const stale = { error: 'Страница изменилась. Запустите задачу снова.' }
  if (!known || request.nonce !== known.nonce) return stale
  if (request.op === 'scroll') {
    window.scrollBy(0, innerHeight * 0.72 * request.direction)
    return { ok: true }
  }
  const ref = known.refs[request.id]
  const d = describe(ref?.el)
  if (
    !d ||
    (request.auto && !d.auto) ||
    d.kind !== ref.kind ||
    d.label !== ref.label ||
    ref.el.href !== ref.href
  )
    return stale
  const el = ref.el
  if (request.op === 'preview') {
    const marker = document.createElement('div')
    marker.style.cssText =
      'position:fixed;pointer-events:none!important;z-index:2147483647;width:22px;height:22px;border:3px solid white;background:#8554ff;box-shadow:0 0 0 7px #8755ff55;border-radius:50%'
    marker.style.left = d.x - 11 + 'px'
    marker.style.top = d.y - 11 + 'px'
    document.documentElement.append(marker)
    marker.animate(
      [{ transform: 'translate(-40px,42px)' }, { transform: 'translate(0,0)' }],
      { duration: 240 },
    )
    setTimeout(() => marker.remove(), 600)
    return { ok: true }
  }
  globalThis.aeroRefs = null
  if (request.op === 'click' && d.kind !== 'field') {
    el.click()
    return { ok: true }
  }
  if (d.kind !== 'field') return stale
  el.focus({ preventScroll: true })
  if (document.activeElement !== el) return stale
  if (request.op === 'type') {
    el.select()
    document.execCommand('insertText', false, request.text)
    return el.value === request.text
      ? { ok: true }
      : { error: 'Поле не приняло текст.' }
  }
  if (request.op === 'enter' && d.search) {
    if (!el.form) return { error: 'Запустите поиск вручную.' }
    el.form.requestSubmit()
    return { ok: true }
  }
  return { error: 'Эта клавиша доступна только в строке поиска.' }
}
module.exports = pageOperation

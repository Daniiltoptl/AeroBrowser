// One animation per local profile. Replay only on a home tab, never over a website.
const welcome = document.querySelector('#welcome')
let dismissTimer
function dismissWelcome() {
  clearTimeout(dismissTimer)
  welcome.hidden = true
  document.querySelector('#shell').inert = false
}
function playWelcome() {
  const reduced =
    matchMedia('(prefers-reduced-motion: reduce)').matches || !cfg.motion
  clearTimeout(dismissTimer)
  welcome.classList.toggle('static', reduced)
  document.querySelector('#shell').inert = true
  welcome.hidden = false
  dismissTimer = setTimeout(dismissWelcome, reduced ? 1500 : 3650)
}
welcome.onclick = dismissWelcome
welcome.addEventListener('wheel', dismissWelcome, { passive: true })
document.addEventListener('keydown', (e) => {
  if (!welcome.hidden && ['Enter', 'Escape', ' '].includes(e.key)) {
    e.preventDefault()
    dismissWelcome()
  }
})

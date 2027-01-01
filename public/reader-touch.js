// Both readers use this small, account-neutral gesture recognizer. Let the
// browser handle normal scrolling, pinch zoom and edge navigation.
(() => {
  'use strict'
  let start
  const cancel = () => { start = null }
  const selecting = () => window.getSelection()?.isCollapsed === false
  // Wait for a completed tap. Pointer down alone may begin a scroll, a
  // selection or a pinch. iOS doesn't always send a click on plain text.
  let tap
  const blank = target => target.closest && !target.closest(
    '.side,.lookupBar,.rangebar,header,footer,nav,dialog,.toolbar,.popover,' +
    'button,a,label,input,textarea,select,summary,[role="button"],[data-at],[contenteditable=true]'
  )
  document.addEventListener('pointerdown', e => {
    tap = null
    if (!e.isPrimary || e.button !== 0 || !blank(e.target) || selecting()) return
    tap = { id: e.pointerId, x: e.clientX, y: e.clientY, scroll: window.scrollY, time: e.timeStamp }
  }, { passive: true })
  document.addEventListener('pointercancel', () => { tap = null })
  document.addEventListener('pointerup', e => {
    const down = tap
    tap = null
    if (!down || down.id !== e.pointerId || !blank(e.target) || e.timeStamp - down.time > 500 ||
        Math.hypot(e.clientX - down.x, e.clientY - down.y) > 10 || window.scrollY !== down.scroll ||
        selecting() || document.querySelector('dialog[open]')) return
    document.dispatchEvent(new CustomEvent('noxi:blank-tap'))
  }, { passive: true })
  document.addEventListener('touchstart', event => {
    cancel()
    const area = event.target.closest?.('[data-page-swipe]')
    if (!area || event.touches.length !== 1 || selecting() ||
        event.target.closest('button,input,textarea,select,a,summary,[contenteditable=true]')) return
    const finger = event.touches[0]
    if (finger.clientX < 28 || finger.clientX > window.innerWidth - 28) return
    start = { area, x: finger.clientX, y: finger.clientY, id: finger.identifier,
      time: event.timeStamp, scroll: window.scrollY, page: area.dataset.pageSwipe }
  }, { passive: true })
  document.addEventListener('touchmove', event => {
    if (!start) return
    const t = event.touches[0]
    if (event.touches.length !== 1 || (Math.abs(t.clientY - start.y) > 12 &&
        Math.abs(t.clientY - start.y) > Math.abs(t.clientX - start.x))) cancel()
  }, { passive: true })
  document.addEventListener('touchcancel', cancel, { passive: true })
  document.addEventListener('touchend', event => {
    if (!start) return
    const { area, x, y, id, time, scroll, page } = start
    cancel()
    const end = event.changedTouches[0]
    if (!end || end.identifier !== id || event.touches.length || event.timeStamp - time > 650 ||
        !area.isConnected || area.dataset.pageSwipe !== page || selecting() ||
        Math.abs(window.scrollY - scroll) > 8 || document.querySelector('dialog[open]')) return
    const dx = end.clientX - x, dy = Math.abs(end.clientY - y)
    const threshold = Math.min(95, Math.max(50, area.clientWidth * .16))
    if (Math.abs(dx) < threshold || Math.abs(dx) < 2 * dy) return
    // A horizontal stroke is never a tap on a word, even at a book boundary.
    if (event.cancelable) event.preventDefault()
    area.dispatchEvent(new CustomEvent('noxi:turn', { bubbles: true, detail: dx < 0 ? 1 : -1 }))
  }, { passive: false })
})()

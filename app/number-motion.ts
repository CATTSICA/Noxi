// Retarget from the last displayed number when a second update arrives mid-animation.
export function animateNumber(
  from: number,
  to: number,
  paint: (n: number) => void,
  host: Pick<Window, 'matchMedia' | 'requestAnimationFrame' | 'cancelAnimationFrame'> = window,
) {
  if (from === to || !host.requestAnimationFrame || !host.matchMedia) {
    paint(to)
    return
  }
  const reduced = host.matchMedia('(prefers-reduced-motion: reduce)')
  if (reduced.matches) {
    paint(to)
    return
  }
  // Library coverage is displayed to a tenth of a percent.
  const scale = Number.isInteger(from) && Number.isInteger(to) ? 1 : 10
  let frame: number
  let start: number | undefined
  let stopped = false
  function stop() {
    stopped = true
    host.cancelAnimationFrame(frame)
    reduced?.removeEventListener?.('change', finish)
  }
  function finish() {
    if (stopped) return
    stop()
    paint(to)
  }
  function tick(now: number) {
    if (stopped) return
    start ??= now
    const elapsed = Math.min(1, (now - start) / 420)
    const raw = from + (to - from) * (1 - (1 - elapsed) ** 3)
    const value = Math.round(raw * scale) / scale
    if (elapsed === 1 || value === to) return finish()
    paint(value)
    frame = host.requestAnimationFrame(tick)
  }
  paint(from)
  frame = host.requestAnimationFrame(tick)
  reduced?.addEventListener?.('change', finish)
  return stop
}

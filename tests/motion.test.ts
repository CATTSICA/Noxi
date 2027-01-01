// Run with node_modules/.bin/tsx --test tests/motion.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'
import { animateNumber } from '../app/number-motion'

function frameClock(reduced = false) {
  let index = 0
  const frames = new Map<number, FrameRequestCallback>()
  const listeners = new Set<() => void>()
  const host = {
    matchMedia: (query: string) => {
      assert.equal(query, '(prefers-reduced-motion: reduce)')
      return {
        matches: reduced,
        addEventListener: (_: string, fn: () => void) => listeners.add(fn),
        removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
      } as unknown as MediaQueryList
    },
    requestAnimationFrame: (fn: FrameRequestCallback) => {
      frames.set(++index, fn)
      return index
    },
    cancelAnimationFrame: (id: number) => { frames.delete(id) },
  }
  function step(now: number) {
    const next = Array.from(frames.values())
    frames.clear()
    next.forEach((fn) => fn(now))
  }
  return {
    host, frames, listeners, step,
    reduce: () => { reduced = true; listeners.forEach((fn) => fn()) },
  }
}

test('updated totals ease in both directions and finish on the actual count', () => {
  for (const [from, to] of [[0, 2500], [820, 3], [34.5, 68.2], [4.1, 4.3]]) {
    const clock = frameClock()
    const seen: number[] = []
    animateNumber(from, to, (n) => seen.push(n), clock.host)
    for (let t = 0; t <= 480; t += 16) clock.step(t)
    assert.equal(seen[0], from)
    assert.equal(seen.at(-1), to)
    assert.ok(seen.some((n) => n !== from && n !== to))
    assert.ok(seen.every((n, i) => !i || (n - seen[i - 1]) * (to - from) >= 0))
    assert.equal(clock.frames.size + clock.listeners.size, 0)
  }
})

test('interruption uses the current number and cancels stale animation frames', () => {
  const clock = frameClock()
  let shown = 0
  const paint = (n: number) => { shown = n }
  const cancel = animateNumber(0, 100, paint, clock.host)
  clock.step(0)
  clock.step(90)
  const middle = shown
  const stale = [...clock.frames.values()][0]
  assert.ok(middle > 0 && middle < 100)
  cancel?.()
  assert.equal(clock.frames.size + clock.listeners.size, 0)
  animateNumber(middle, 19, paint, clock.host)
  assert.equal(shown, middle)
  clock.step(110)
  clock.step(900)
  stale(1000)
  assert.equal(shown, 19)
  assert.equal(clock.frames.size + clock.listeners.size, 0)
})

test('reduced motion is honoured at mount and when the system preference changes', () => {
  for (const initial of [false, true]) {
    const clock = frameClock(initial)
    const seen: number[] = []
    animateNumber(100, 4, (n) => seen.push(n), clock.host)
    if (initial) assert.deepEqual(seen, [4])
    else {
      clock.step(0)
      clock.step(95)
      assert.notEqual(seen.at(-1), 4)
      clock.reduce()
    }
    assert.equal(seen.at(-1), 4)
    assert.equal(clock.frames.size + clock.listeners.size, 0)
  }
})

test('static values and hosts without animation support need no frames', () => {
  const clock = frameClock()
  const seen: number[] = []
  animateNumber(15, 15, (n) => seen.push(n), clock.host)
  animateNumber(15, 37, (n) => seen.push(n), {} as Window)
  assert.deepEqual(seen, [15, 37])
  assert.equal(clock.frames.size + clock.listeners.size, 0)
})

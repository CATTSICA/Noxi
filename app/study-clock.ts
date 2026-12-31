import { useEffect } from 'react'
import { day } from './model'
export type Track = (
  seconds: number,
  reviews: number,
  reviewTime?: number,
  date?: string,
  word?: string,
) => void
// Match the existing reading timeout. Split a session at local midnight so
// late-night study goes into the correct squares, including around DST.
export function useStudyClock(track: Track, enabled: boolean, word?: string) {
  useEffect(() => {
    if (!enabled) return
    let last = Date.now(),
      tick = last,
      date = day(),
      ms = 0
    function active() {
      last = Date.now()
    }
    function flush() {
      const seconds = Math.floor(ms / 1000)
      if (seconds) {
        track(word ? 0 : seconds, 0, word ? seconds : 0, date, word)
        ms -= seconds * 1000
      }
    }
    function update() {
      const now = Date.now()
      let t = Math.max(tick, now - 10000)
      const end = Math.min(now, last + 120000)
      while (t < end) {
        const from = new Date(t)
        const key = day(from)
        if (date !== key) {
          flush()
          ms = 0
          date = key
        }
        const stop = Math.min(
          end,
          new Date(from.getFullYear(), from.getMonth(), from.getDate() + 1).getTime(),
        )
        ms += stop - t
        t = stop
      }
      tick = now
      if (ms >= 30000) flush()
    }
    function change() {
      if (document.hidden) {
        update()
        flush()
      } else {
        active()
        tick = Date.now()
      }
    }
    const timer = setInterval(() => {
      if (!document.hidden) update()
    }, 5000)
    window.addEventListener('pointerdown', active)
    window.addEventListener('keydown', active)
    window.addEventListener('scroll', active)
    document.addEventListener('visibilitychange', change)
    return () => {
      clearInterval(timer)
      window.removeEventListener('pointerdown', active)
      window.removeEventListener('keydown', active)
      window.removeEventListener('scroll', active)
      document.removeEventListener('visibilitychange', change)
      if (!document.hidden) update()
      flush()
    }
  }, [track, enabled, word])
}

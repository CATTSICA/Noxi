import { useCallback, useEffect, useRef } from 'react'
import type { Store, Word } from './model'
import type { Cloud } from './sync'

// Each open reader writes its own counters. Replayed sync requests are idempotent,
// and readers on two devices never overwrite each other's encounters.
export function encounterCounts(db: Store) {
  const totals = new Map<string, number>()
  for (const k of Object.keys(db)) {
    if (!k.startsWith('seen:')) continue
    for (const [word, count] of Object.entries(db[k as `seen:${string}`] || {})) {
      if (!db[`ignored:${word}`] && Number.isSafeInteger(count) && count > 0)
        totals.set(word, (totals.get(word) || 0) + count)
    }
  }
  return totals
}

export function useEncounters(
  { write, cache }: Cloud,
  book: string,
  page: number,
  tokens: Word[],
  layout: 'reader' | 'parallel' | 'focus',
  covered: boolean,
) {
  const bucket = useRef('')
  const trail = useRef('')
  const visit = useRef({ page, counted: new Set<number>() })
  const record = useCallback(
    (hits: [number, string][]) => {
      const batch = new Map<string, number>()
      hits = hits.filter(([, key]) => !cache.current[`ignored:${key}`])
      for (const [, key] of hits) batch.set(key, (batch.get(key) || 0) + 1)
      if (batch.size) {
        const previous = cache.current[`seen:${bucket.current}`]
        // Keep each update comfortably below the sync record size limit.
        if (!previous || JSON.stringify(previous).length > 40000)
          bucket.current = crypto.randomUUID()
        const k = `seen:${bucket.current}` as const
        const counts = new Map(Object.entries(cache.current[k] || {}))
        for (const [key, count] of batch) counts.set(key, (counts.get(key) || 0) + count)
        write(k, Object.fromEntries(counts))
        // Store book offsets only. A long novel is never duplicated into sync records.
        const prev = cache.current[`trail:${trail.current}`]
        if (!prev || prev.book !== book || JSON.stringify(prev).length > 36000)
          trail.current = crypto.randomUUID()
        const route = `trail:${trail.current}` as const
        write(route, { book, hits: [...(cache.current[route]?.hits || []), ...hits] })
      }
    },
    [cache, write, book],
  )
  useEffect(() => {
    if (visit.current.page !== page) visit.current = { page, counted: new Set() }
    if (covered) return
    const { counted } = visit.current
    const remaining = new Map(
      tokens.filter((t) => !counted.has(t.start)).map((t) => [t.start, t.key]),
    )
    const visible = new Map<HTMLElement, number>()
    let timer: ReturnType<typeof setTimeout>
    function schedule() {
      clearTimeout(timer)
      if (visible.size && !document.hidden)
        timer = setTimeout(
          flush,
          Math.max(0, Math.min(...visible.values()) - performance.now()) + 50,
        )
    }
    function flush() {
      if (document.hidden || document.querySelector('dialog[open]')) return
      const now = performance.now()
      const batch: [number, string][] = []
      for (const [el, due] of visible) {
        if (due > now) continue
        visible.delete(el)
        observer.unobserve(el)
        const at = Number(el.dataset.at)
        const key = remaining.get(at)
        if (!key || counted.has(at)) continue
        counted.add(at)
        batch.push([at, key])
      }
      record(batch)
      schedule()
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const el = entry.target as HTMLElement
          if (entry.isIntersecting && entry.intersectionRatio >= 0.5)
            visible.set(el, performance.now() + 450)
          else visible.delete(el)
        }
        schedule()
      },
      { threshold: 0.5, rootMargin: '-65px 0px 0px' },
    )
    function observe() {
      observer.disconnect()
      visible.clear()
      clearTimeout(timer)
      if (document.hidden || document.querySelector('dialog[open]')) return
      document.querySelectorAll<HTMLElement>('.prose [data-at]').forEach((el) => {
        if (remaining.has(Number(el.dataset.at)) && !counted.has(Number(el.dataset.at)))
          observer.observe(el)
      })
    }
    observe()
    document.addEventListener('visibilitychange', observe)
    document.addEventListener('close', observe, true)
    return () => {
      observer.disconnect()
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', observe)
      document.removeEventListener('close', observe, true)
    }
  }, [page, tokens, layout, covered, record])

  // An immediate tap is an encounter even before the visibility delay elapses.
  return (from: number, to: number) => {
    const batch: [number, string][] = []
    for (const { start, key } of tokens) {
      if (start < from || start >= to || visit.current.counted.has(start)) continue
      visit.current.counted.add(start)
      batch.push([start, key])
    }
    record(batch)
  }
}

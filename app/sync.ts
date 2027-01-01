'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { post, type Store } from './model'
import { checkSyncAccount, travelKey, waiting } from './offline-queue'
import { legacyDisplay } from './account-display'
type Change = { k: string; data: unknown; stamp: number }
type Row = { k: string; data: string; stamp: number; rev: number }
export type Write = <K extends keyof Store>(k: K, data: Store[K] | null) => void
export type Cloud = ReturnType<typeof useCloud>
export function useCloud(owner: string) {
  const [db, set] = useState<Store>({})
  const [ready, loaded] = useState(false)
  const [status, show] = useState('Syncing')
  const [lastSync, setLastSync] = useState<number | null>(null)
  const [lastFailure, setLastFailure] = useState<number | null>(null)
  const [queueSaved, setQueueSaved] = useState(true)
  const revision = useRef(0)
  const cache = useRef<Store>({})
  const versions = useRef(new Map<string, number>())
  const storeKey = 'lumi-outbox:' + owner
  const out = useRef<Record<string, Change>>({})
  const cursor = useRef(0),
    working = useRef(false),
    push = useRef(() => {})
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const keep = useCallback(() => {
    try {
      localStorage.setItem(storeKey, JSON.stringify(out.current))
      setQueueSaved(true)
      return true
    } catch {
      setQueueSaved(false)
      return false
    }
  }, [storeKey])
  const put = useCallback((k: string, data: unknown, stamp: number) => {
    // Book changes have already been committed by /api/books. The ordered
    // server revisions, not a possibly skewed device clock, control their order.
    if (!k.startsWith('book:') && (versions.current.get(k) || 0) > stamp) return
    versions.current.set(k, stamp)
    const obj = cache.current as Record<string, unknown>
    if (data === null && k.startsWith('book:')) {
      try {
        const prefix = 'lumi-parallel-v1:' + k.slice(5) + ':'
        for (const entry of Object.keys(localStorage))
          if (entry.startsWith(prefix)) localStorage.removeItem(entry)
      } catch {}
    }
    if (data === null) delete obj[k]
    else obj[k] = data
  }, [])
  const write: Write = useCallback(
    (k: string, data: unknown) => {
      const stamp = Math.max(Date.now(), (versions.current.get(k) || 0) + 1)
      put(k, data, stamp)
      set({ ...cache.current })
      // Book writes are acknowledged by the upload endpoint before the list changes.
      if (k.startsWith('book:')) return
      out.current[k] = { k, data, stamp }
      keep()
      show('Saving')
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => push.current(), 300)
    },
    [keep, put],
  )
  useEffect(() => {
    let alive = true
    let firstPull = true
    let requested = false
    try {
      const queue = JSON.parse(localStorage.getItem(storeKey) || '{}') as Record<string, Change>
      for (const k of Object.keys(queue)) if (k.startsWith('book:')) delete queue[k]
      for (const { k, data, stamp } of Object.values(queue)) put(k, data, stamp)
      Object.assign(out.current, queue)
      keep()
    } catch {
      setQueueSaved(false)
    }
    const receive = () => {
      try {
        const key = travelKey(owner)
        const raw = localStorage.getItem(key)
        if (!raw) return
        const rows = waiting(owner, out.current, raw)
        for (const row of rows) {
          if (row.stamp <= (versions.current.get(row.k) || 0)) continue
          put(row.k, row.data, row.stamp)
          out.current[row.k] = row
        }
        // Never discard the only copy when local storage is full.
        if (keep() && localStorage.getItem(key) === raw) localStorage.removeItem(key)
        if (rows.length) set({ ...cache.current })
      } catch {
        setQueueSaved(false)
      }
    }
    receive()
    // Keep track of downloaded pages until the entire pull succeeds. A retry
    // can return an empty final page after earlier pages advanced the cursor.
    let changed = true
    const refresh = async () => {
      if (!alive) return
      if (working.current) {
        requested = true
        return
      }
      working.current = true
      requested = false
      try {
        const batch = Object.values(out.current).slice(0, 40)
        if (batch.length) {
          await post('sync', batch, 14000, owner)
          if (!alive) return
          for (const row of batch) if (out.current[row.k]?.stamp === row.stamp) delete out.current[row.k]
          keep()
        }
        for (;;) {
          const result = await fetch('/api/sync?after=' + cursor.current, {
            cache: 'no-store',
            headers: { 'x-noxi-account': encodeURIComponent(owner) },
            signal: AbortSignal.timeout(16000),
          })
          checkSyncAccount(result, owner)
          if (!result.ok) throw Error()
          const rows = (await result.json()) as Row[]
          if (!alive) return
          for (const row of rows) {
            put(row.k, JSON.parse(row.data), row.stamp)
            // Usage shares the sync stream but is excluded from manual backups.
            if (!row.k.startsWith('usage:')) revision.current = Math.max(revision.current, row.rev)
            changed = true
            cursor.current = Math.max(cursor.current, row.rev)
          }
          if (rows.length < 150) break
        }
        if (!alive) return
        if (firstPull) {
          firstPull = false
          for (const row of legacyDisplay(cache.current, owner)) {
            if (versions.current.has(row.k)) continue
            put(row.k, row.data, row.stamp)
            out.current[row.k] = row
          }
          if (Object.keys(out.current).length) keep()
        }
        if (changed || batch.length) set({ ...cache.current })
        changed = false
        loaded(true)
        if (Object.keys(out.current).length) {
          show('Saving')
          setTimeout(refresh, 100)
        } else {
          setLastSync(Date.now())
          show('Synced')
        }
      } catch {
        if (alive) {
          setLastFailure(Date.now())
          show('Retry sync')
        }
      } finally {
        working.current = false
        if (!alive || requested) setTimeout(() => push.current(), 100)
      }
    }
    push.current = refresh
    refresh()
    const poll = setInterval(() => {
      if (!document.hidden) refresh()
    }, 12000)
    const focus = () => {
      if (!document.hidden) { receive(); void refresh() }
      else flush()
    }
    // Let reader/clock listeners commit the last visible word and study time
    // before taking the batch. The durable queue also survives iOS suspension.
    function flush() {
      queueMicrotask(() => {
        if (alive && Object.keys(out.current).length) void refresh()
      })
    }
    window.addEventListener('focus', focus)
    window.addEventListener('pageshow', focus)
    window.addEventListener('pagehide', flush)
    window.addEventListener('noxi:pause', flush)
    window.addEventListener('noxi:resume', focus)
    window.addEventListener('online', focus)
    document.addEventListener('visibilitychange', focus)
    return () => {
      alive = false
      clearInterval(poll)
      if (timer.current) clearTimeout(timer.current)
      window.removeEventListener('focus', focus)
      window.removeEventListener('pageshow', focus)
      window.removeEventListener('pagehide', flush)
      window.removeEventListener('noxi:pause', flush)
      window.removeEventListener('noxi:resume', focus)
      window.removeEventListener('online', focus)
      document.removeEventListener('visibilitychange', focus)
    }
  }, [owner, storeKey, put, keep])
  const refresh = useCallback(() => {
    // A pull during an automatic background check queues one more pass.
    show('Syncing')
    push.current()
  }, [])
  return {
    db, cache, write, ready, status, refresh, lastSync, lastFailure, queueSaved,
    pending: Object.keys(out.current).length,
    revision: revision.current,
  }
}

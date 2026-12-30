'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { post, type Store } from './model'
type Change = { k: string; data: unknown; stamp: number }
type Row = { k: string; data: string; stamp: number; rev: number }
export type Write = <K extends keyof Store>(k: K, data: Store[K] | null) => void
export type Cloud = ReturnType<typeof useCloud>
export function useCloud(owner: string) {
  const [db, set] = useState<Store>({})
  const [ready, loaded] = useState(false)
  const [status, show] = useState('Syncing')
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
    } catch {}
  }, [storeKey])
  const put = useCallback((k: string, data: unknown, stamp: number) => {
    if ((versions.current.get(k) || 0) > stamp) return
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
    try {
      const queue = JSON.parse(localStorage.getItem(storeKey) || '{}') as Record<string, Change>
      for (const k of Object.keys(queue)) if (k.startsWith('book:')) delete queue[k]
      for (const { k, data, stamp } of Object.values(queue)) put(k, data, stamp)
      Object.assign(out.current, queue)
      keep()
    } catch {}
    const refresh = async () => {
      if (working.current) return
      working.current = true
      try {
        const batch = Object.values(out.current).slice(0, 40)
        if (batch.length) {
          await post('sync', batch, 14000)
          for (const row of batch) if (out.current[row.k]?.stamp === row.stamp) delete out.current[row.k]
          keep()
        }
        let changed = false
        for (;;) {
          const result = await fetch('/api/sync?after=' + cursor.current, {
            cache: 'no-store',
            signal: AbortSignal.timeout(16000),
          })
          if (!result.ok) throw Error()
          const rows = (await result.json()) as Row[]
          for (const row of rows) {
            put(row.k, JSON.parse(row.data), row.stamp)
            changed = true
            cursor.current = Math.max(cursor.current, row.rev)
          }
          if (rows.length < 150) break
        }
        if (!alive) return
        if (changed || !cursor.current || batch.length) set({ ...cache.current })
        loaded(true)
        if (Object.keys(out.current).length) {
          show('Saving')
          setTimeout(refresh, 100)
        } else show('Synced')
      } catch {
        if (alive) show('Retry sync')
      } finally {
        working.current = false
        if (!alive) setTimeout(() => push.current(), 100)
      }
    }
    push.current = refresh
    refresh()
    const poll = setInterval(() => {
      if (!document.hidden) refresh()
    }, 12000)
    const focus = () => {
      if (!document.hidden || Object.keys(out.current).length) refresh()
    }
    window.addEventListener('focus', focus)
    window.addEventListener('online', focus)
    document.addEventListener('visibilitychange', focus)
    return () => {
      alive = false
      clearInterval(poll)
      window.removeEventListener('focus', focus)
      window.removeEventListener('online', focus)
      document.removeEventListener('visibilitychange', focus)
    }
  }, [storeKey, put, keep])
  return { db, cache, write, ready, status, refresh: () => push.current() }
}

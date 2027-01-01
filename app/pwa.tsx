'use client'
import { useEffect, useRef, useState } from 'react'
import { ArrowDownToLine, Check, ChevronRight, RefreshCw, Smartphone, Trash2 } from 'lucide-react'
import type { Book } from './model'
import type { Cloud } from './sync'
import { releaseDevice } from './reminder-client'
import { checkSyncAccount } from './offline-queue'
import { story } from './story'
import { activateShelf, offlineOwner, updateShelf } from './offline'
import { rememberArticle } from './shortcut'
import { BusyMark } from './motion'

type InstallPrompt = Event & {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export function SignedOut() {
  useEffect(() => {
    rememberArticle()
    void releaseDevice('').catch(() => {})
    void activateShelf('').catch(() => {})
  }, [])
  return null
}

async function prepare() {
  if (!window.isSecureContext || !('serviceWorker' in navigator) || !('indexedDB' in window))
    throw Error('Offline reading needs a secure browser with device storage.')
  const registration = await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
  await navigator.serviceWorker.ready
  if (registration.scope !== location.origin + '/') throw Error('Unexpected app scope')
}

export function usePWA(owner: string, cloud: Cloud) {
  const [installed, setInstalled] = useState(false)
  const [available, setAvailable] = useState(false)
  const [problem, setProblem] = useState('')
  const [saved, setSaved] = useState<string[]>([])
  const [prompt, setPrompt] = useState<InstallPrompt>()
  const [online, setOnline] = useState(true)
  const [attempt, retry] = useState(0)
  const [native, setNative] = useState(false)
  const [expired, endSession] = useState(false)
  useEffect(() => {
    if (navigator.userAgent.includes('NoxiIOS/')) { setNative(true); return }
    const standalone = window.matchMedia('(display-mode: standalone)')
    const detect = () => {
      const active = standalone.matches || !!(navigator as Navigator & { standalone?: boolean }).standalone
      if (active) document.documentElement.dataset.installed = 'true'
      else delete document.documentElement.dataset.installed
      setInstalled(active)
    }
    const accept = (event: Event) => { event.preventDefault(); setPrompt(event as InstallPrompt) }
    const finish = () => { setPrompt(undefined); setInstalled(true) }
    const connection = () => setOnline(navigator.onLine !== false)
    detect()
    connection()
    window.addEventListener('beforeinstallprompt', accept)
    window.addEventListener('appinstalled', finish)
    window.addEventListener('online', connection)
    window.addEventListener('offline', connection)
    standalone.addEventListener('change', detect)
    return () => {
      window.removeEventListener('beforeinstallprompt', accept)
      window.removeEventListener('appinstalled', finish)
      window.removeEventListener('online', connection)
      window.removeEventListener('offline', connection)
      standalone.removeEventListener('change', detect)
    }
  }, [])
  useEffect(() => {
    if (expired || navigator.userAgent.includes('NoxiIOS/')) return
    if (!('indexedDB' in window) || !('serviceWorker' in navigator) || !window.isSecureContext) {
      setProblem('Offline reading needs a secure browser with device storage.')
      return
    }
    void releaseDevice(owner).catch(() => {})
    let alive = true
    const warn = () => {
      if (alive) setProblem('Offline reading could not start. Check device storage and try again online.')
    }
    const timer = setTimeout(warn, 18000)
    const changed = (event: StorageEvent) => {
      if ((event.key === offlineOwner || !event.key) && localStorage.getItem(offlineOwner) !== owner)
        location.reload()
    }
    const ended = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== owner) return
      alive = false
      endSession(true)
      void releaseDevice('').catch(() => {})
      setSaved([])
      setAvailable(false)
      setProblem('Sign in again to enable offline reading.')
      try {
        if (localStorage.getItem(offlineOwner) === owner) void activateShelf('').catch(() => {})
      } catch {}
    }
    window.addEventListener('noxi:session-ended', ended)
    window.addEventListener('storage', changed)
    activateShelf(owner).then(async ids => {
      if (!alive) return
      setSaved(ids)
      await prepare()
      if (alive) { setAvailable(true); setProblem('') }
    }).catch(warn).finally(() => clearTimeout(timer))
    return () => {
      alive = false
      clearTimeout(timer)
      window.removeEventListener('noxi:session-ended', ended)
      window.removeEventListener('storage', changed)
    }
  }, [owner, attempt, expired])
  useEffect(() => {
    if (!cloud.ready || !saved.length || expired) return
    const timer = setTimeout(() => {
      updateShelf(owner, cloud.cache.current).then(ids => {
        setSaved(prev => prev.join() === ids.join() ? prev : ids)
      }).catch(() => setProblem('Offline copies could not be refreshed. Check device storage.'))
    }, 350)
    return () => clearTimeout(timer)
  }, [owner, cloud.ready, cloud.db, cloud.cache, saved.length, expired])
  async function install() {
    if (!prompt) return
    setPrompt(undefined)
    try { await prompt.prompt(); await prompt.userChoice } catch { /* Manual instructions stay visible. */ }
  }
  const busy = useRef(false)
  async function change(book?: Book, action?: { text?: string }) {
    if (busy.current) throw Error('Another download is in progress')
    busy.current = true
    try {
      if (!book) return setSaved(await updateShelf(owner, cloud.cache.current, { clear: true }))
      if (!action && saved.includes(book.id))
        return setSaved(await updateShelf(owner, cloud.cache.current, { remove: book.id }))
      const loadedText = action?.text
      let body = loadedText ?? story
      if (loadedText === undefined && book.id !== 'cluj') {
        const res = await fetch('/api/books?id=' + encodeURIComponent(book.id), {
          headers: { 'x-noxi-account': encodeURIComponent(owner) },
          cache: 'no-store', signal: AbortSignal.timeout(30000),
        })
        checkSyncAccount(res, owner)
        if (!res.ok || !res.headers.get('content-type')?.includes('text/plain')) throw Error()
        body = await res.text()
      }
      setSaved(await updateShelf(owner, cloud.cache.current, { book, body }))
    } finally { busy.current = false }
  }
  return {
    saved, available, problem, online, installed, native, install: prompt ? install : null, change,
    retry: () => { if (expired) return location.reload(); setProblem(''); retry(n => n + 1) },
  }
}

export type PWA = ReturnType<typeof usePWA>
export function AppLink({ app, open }: { app: PWA; open(): void }) {
  if (app.native) return null
  return (
    <button className="panel appLink" onClick={open}>
      <Smartphone />
      <span>{app.installed ? 'Offline reading' : 'Install Noxi & read offline'}
        <small>{app.saved.length ? app.saved.length + ' saved on this device' : 'Choose books to take with you'}</small>
      </span>
      <ChevronRight />
    </button>
  )
}
export function AppSettings({ app, books }: { app: PWA; books: Book[] }) {
  const [busy, setBusy] = useState('')
  const [message, say] = useState('')
  const [confirm, ask] = useState(false)
  async function change(b?: Book, refresh = false) {
    setBusy(b?.id || '*')
    say('')
    ask(false)
    try {
      await app.change(b, refresh ? {} : undefined)
      say(!b ? 'Offline copies cleared.' : refresh ? 'Updated this download and its chapters.' : app.saved.includes(b.id)
        ? 'Offline copy removed. Your library is unchanged.' : 'Saved on this device.')
    } catch { say('Couldn’t update this device. Check your connection and free space, then try again.') }
    finally { setBusy('') }
  }
  return (
    <section className="appSettings">
      {!app.installed && (
        <div className="installHelp">
          <img width="52" height="52" src="/apple.png" alt="" />
          <div>
            <strong>Keep Noxi on your Home Screen</strong>
            <p>On iPhone or iPad, open this page in Safari. Tap <b>Share</b> and choose <b>Add to Home Screen</b> (under More on some iPads), turn on <b>Open as Web App</b> if shown, then tap <b>Add</b>.</p>
            {app.install ? <button className="primary" onClick={app.install}>Install Noxi</button>
              : <p>On Windows, look for the install option in the Edge or Chrome menu.</p>}
          </div>
        </div>
      )}
      {typeof window !== 'undefined' && window.location.origin === 'https://lumi-lectura-r7v2.awakemap2048.chatgpt.site' && (
        <div className="noxiTransfer">
          <img width="123" height="123" src="/noxi-install.png" alt="QR code to open Noxi on another device" />
          <div>
            <strong>Continue on iPhone or iPad</strong>
            <p>Scan with Camera, open in Safari and sign in with the same account. Choose Share → Add to Home Screen. Open the new icon online to sync your library.</p>
          </div>
        </div>
      )}
      <h3>Offline reading</h3>
      {!app.installed && <p>Open the installed app online before saving books there. Downloads can be separate from this browser.</p>}
      <p>Anyone using this device offline can read downloaded texts and saved meanings. Your place, bookmarks and text size sync when you reconnect. New translations need internet.</p>
      {app.problem ? <p role="alert">{app.problem} <button className="link" onClick={app.retry}>Retry</button></p>
        : !app.available && <p role="status">Preparing offline reading…</p>}
      <div className="appList">
        {books.map(b => {
          const saved = app.saved.includes(b.id)
          return (
            <div className="appBook" key={b.id}>
              <span lang="ro">{b.title}{saved && <small lang="en"><Check /> On device</small>}</span>
              {saved && <button className="icon refreshBook" aria-label={'Update download · ' + b.title}
                title="Update download and chapters" disabled={!!busy || !app.online || !app.available}
                onClick={() => change(b, true)}><RefreshCw /></button>}
              <button className={saved ? 'link' : 'outline'} disabled={!!busy || (!saved && (!app.online || !app.available))}
                aria-label={(saved ? 'Remove offline copy of ' : 'Save offline · ') + b.title}
                onClick={() => change(b)}>
                {busy === b.id ? <BusyMark /> : saved ? <Trash2 /> : <ArrowDownToLine />}
                {saved ? 'Remove' : 'Save offline'}
              </button>
            </div>
          )
        })}
      </div>
      <p role="status">{message}</p>
      {!!app.saved.length && (confirm
        ? <div className="row"><button className="outline" disabled={!!busy} onClick={() => change()}>Clear offline copies</button>
            <button className="link" onClick={() => ask(false)}>Cancel</button></div>
        : <button className="link" disabled={!!busy} onClick={() => ask(true)}>Remove all offline copies</button>)}
    </section>
  )
}

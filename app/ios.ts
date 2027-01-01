'use client'
import { useEffect, useRef } from 'react'

type State = {
  screen: string
  ready: boolean
  status: string
  pending: number
  theme: string
  level: number
  xp: number
}
type Host = Window & {
  webkit?: { messageHandlers?: { noxi?: { postMessage: (message: State & {
    version: number; modal: boolean; focus: boolean
  }) => void } } }
}

// The iOS shell hosts this same signed-in reader. No cookies, account IDs,
// source passages or vocabulary are passed through its navigation channel.
export function useIOS(state: State, run: (command: string) => void) {
  const action = useRef(run)
  useEffect(() => { action.current = run }, [run])
  const { screen, ready, status, pending, theme, level, xp } = state
  useEffect(() => {
    const handler = (window as Host).webkit?.messageHandlers?.noxi
    if (!handler || !navigator.userAgent.includes('NoxiIOS/')) return
    const root = document.documentElement
    let previous = ''
    const report = () => {
      const modal = !!document.querySelector('dialog[open]')
      const focus = !!document.querySelector('.focusReader')
      const key = String(modal) + String(focus)
      if (previous === key) return
      try {
        handler.postMessage({ version: 1, screen, ready, status, pending, theme, level, xp, modal, focus })
        previous = key
      } catch {
        delete root.dataset.noxiApp
      }
    }
    const receive = (event: Event) => {
      const command = (event as CustomEvent<unknown>).detail
      if (typeof command !== 'string' || document.querySelector('dialog[open]')) return
      action.current(command)
    }
    const observer = new MutationObserver(report)
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open', 'class'] })
    window.addEventListener('noxi:command', receive)
    report()
    return () => {
      observer.disconnect()
      window.removeEventListener('noxi:command', receive)
    }
  }, [screen, ready, status, pending, theme, level, xp])
}

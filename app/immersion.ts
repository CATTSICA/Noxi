'use client'
import { useEffect, useRef, useState } from 'react'

// Focus works even when browser chrome is controlled by iOS or an embedding host.
export function useImmersion(focus: boolean, settings: boolean, leave: () => void) {
  const owns = useRef(false)
  const [quiet, hide] = useState(false)
  const onExit = useRef(leave)
  onExit.current = leave
  function enter() {
    const root = document.documentElement
    if (
      !document.fullscreenEnabled ||
      document.fullscreenElement ||
      root.dataset.installed ||
      root.dataset.noxiApp
    )
      return
    owns.current = true
    try {
      root.requestFullscreen({ navigationUI: 'hide' }).catch(() => {
        owns.current = false
      })
    } catch {
      owns.current = false
    }
  }
  useEffect(() => {
    if (!focus) return
    function changed() {
      if (owns.current && !document.fullscreenElement) {
        owns.current = false
        onExit.current()
      }
    }
    document.addEventListener('fullscreenchange', changed)
    return () => {
      document.removeEventListener('fullscreenchange', changed)
      if (owns.current && document.fullscreenElement === document.documentElement)
        void document.exitFullscreen().catch(() => {})
      owns.current = false
    }
  }, [focus])
  useEffect(() => {
    hide(false)
    if (!focus || settings) return
    let timer: ReturnType<typeof setTimeout>
    const wake = () => {
      hide(false)
      clearTimeout(timer)
      timer = setTimeout(() => hide(true), 3200)
    }
    const tap = (e: Event) => {
      if (!(e.target as Element)?.closest('.focusReader')) return
      wake()
    }
    wake()
    document.addEventListener('click', tap)
    document.addEventListener('keydown', wake)
    document.addEventListener('focusin', wake)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('click', tap)
      document.removeEventListener('keydown', wake)
      document.removeEventListener('focusin', wake)
    }
  }, [focus, settings])
  return { enter, quiet }
}

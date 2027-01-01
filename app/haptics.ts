'use client'
import { useEffect, useState } from 'react'

type Host = Window & {
  webkit?: { messageHandlers?: { noxi?: { postMessage: (body: { version: 1; haptic: 'light' | 'soft' }) => void } } }
}

export function usePhone() {
  const [phone, setPhone] = useState({ iphone: false, switches: false })
  useEffect(() => {
    if (!/iPhone/.test(navigator.userAgent)) return
    const input = document.createElement('input')
    setPhone({
      iphone: true,
      switches: !navigator.userAgent.includes('NoxiIOS/') && 'switch' in input,
    })
  }, [])
  return phone
}

// On the web, actual WebKit switch controls handle their own touch feedback.
// Only the verified native shell receives impact requests.
export function impact(enabled: boolean, style: 'light' | 'soft' = 'soft') {
  if (!enabled || typeof window === 'undefined' || !navigator.userAgent.includes('NoxiIOS/')) return
  if (document.documentElement.dataset.noxiApp !== 'ios') return
  try { (window as Host).webkit?.messageHandlers?.noxi?.postMessage({ version: 1, haptic: style }) }
  catch { /* Haptics must never interrupt reading or saving. */ }
}

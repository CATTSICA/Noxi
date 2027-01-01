'use client'
import { useEffect, useRef, useState, type ReactNode, type HTMLAttributes } from 'react'
import { ArrowDown, Check, EyeOff, Pencil, RefreshCw, WifiOff } from 'lucide-react'
import type { Book } from './model'
import type { Cloud } from './sync'

export function bookPress(book: Book, open: (book: Book) => void): HTMLAttributes<HTMLElement> {
  return {
    onPointerDown(e) {
      if (!e.isPrimary || e.button !== 0 || (e.target as Element).closest('.quickTrigger')) return
      const el = e.currentTarget,
        x = e.clientX,
        y = e.clientY
      delete el.dataset.held
      const timer = window.setTimeout(() => {
        cancel()
        if (
          !el.isConnected ||
          document.hidden ||
          el.dataset.held ||
          document.querySelector('dialog[open]')
        )
          return
        el.dataset.held = '1'
        open(book)
      }, 520)
      function move(ev: PointerEvent) {
        if (Math.hypot(ev.clientX - x, ev.clientY - y) > 10) cancel()
      }
      function cancel() {
        window.clearTimeout(timer)
        window.removeEventListener('pointermove', move, true)
        for (const name of ['pointerup', 'pointercancel', 'pointerdown', 'blur', 'scroll'])
          window.removeEventListener(name, cancel, true)
      }
      window.addEventListener('pointermove', move, true)
      for (const name of ['pointerup', 'pointercancel', 'pointerdown', 'blur', 'scroll'])
        window.addEventListener(name, cancel, true)
    },
    onContextMenu(e) {
      e.preventDefault()
      if (!e.currentTarget.dataset.held && !document.querySelector('dialog[open]')) {
        e.currentTarget.dataset.held = '1'
        open(book)
      }
    },
    onClickCapture(e) {
      if (e.currentTarget.dataset.held && e.detail) {
        e.stopPropagation()
        e.preventDefault()
        delete e.currentTarget.dataset.held
      }
    },
  }
}

export function SwipeWord({
  children,
  term,
  edit,
  ignore,
}: {
  children: ReactNode
  term: string
  edit(): void
  ignore(): void
}) {
  const row = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; id: number; start: number; dx: number } | null>(null)
  const block = useRef(false)
  const [open, show] = useState(false)
  const [offset, setOffset] = useState<number | null>(null)
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => {
      if (!row.current?.contains(e.target as Node)) show(false)
    }
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') show(false)
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('keydown', close)
    }
  }, [open])
  const width = 152
  const stop = () => {
    drag.current = null
    setOffset(null)
  }
  return (
    <div className="swipeWord" ref={row}>
      {(open || offset !== null) && (
        <div className="swipeTools" style={{ width }} inert={!open}>
          <button
            aria-label={'Edit ' + term}
            onClick={() => {
              show(false)
              edit()
            }}
          >
            <Pencil size={18} />
            Edit
          </button>
          <button
            aria-label={'Ignore ' + term}
            onClick={() => {
              show(false)
              ignore()
            }}
          >
            <EyeOff size={18} />
            Ignore
          </button>
        </div>
      )}
      <div
        className="swipeFace"
        data-moving={offset !== null || undefined}
        style={{ transform: 'translateX(' + (offset ?? (open ? -width : 0)) + 'px)' }}
        onPointerDown={(e) => {
          block.current = false
          if (!e.isPrimary) {
            stop()
            return
          }
          if (
            e.pointerType === 'mouse' ||
            e.clientX < 26 ||
            e.clientX > window.innerWidth - 24 ||
            (e.target as Element).closest('select,input,label')
          )
            return
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, start: open ? -width : 0, dx: 0 }
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d || d.id !== e.pointerId) return
          const dx = e.clientX - d.x,
            dy = e.clientY - d.y
          if (!block.current) {
            if (Math.hypot(dx, dy) < 9) return
            if (Math.abs(dx) < 1.6 * Math.abs(dy) || (!open && dx > 0)) {
              stop()
              return
            }
            block.current = true
            e.currentTarget.setPointerCapture?.(d.id)
          }
          d.dx = dx
          setOffset(Math.max(-width, Math.min(0, d.start + dx)))
        }}
        onPointerUp={(e) => {
          const d = drag.current
          if (!d || d.id !== e.pointerId) return
          if (block.current) show(open ? d.dx < 38 : d.dx < -40)
          stop()
        }}
        onPointerCancel={stop}
        onClickCapture={(e) => {
          if (e.detail && (block.current || open)) {
            e.preventDefault()
            e.stopPropagation()
            if (!block.current) show(false)
            block.current = false
          }
        }}
      >
        {children}
      </div>
    </div>
  )
}

export function PullSync({ cloud }: { cloud: Cloud }) {
  const [amount, drag] = useState(0)
  const [pending, start] = useState(false)
  const [result, report] = useState('')
  const status = cloud.status
  useEffect(() => {
    if (!pending || (status !== 'Synced' && status !== 'Retry sync')) return
    start(false)
    report(status === 'Synced' ? 'Synced' : 'Sync unavailable')
  }, [pending, status, cloud.lastSync, cloud.lastFailure])
  useEffect(() => {
    if (!result) return
    const timer = setTimeout(() => report(''), 1500)
    return () => clearTimeout(timer)
  }, [result])
  useEffect(() => {
    let finger: Touch | undefined,
      distance = 0
    const cancel = () => {
      finger = undefined
      distance = 0
      drag(0)
    }
    const down = (e: TouchEvent) => {
      cancel()
      if (
        pending ||
        window.scrollY > 1 ||
        e.touches.length !== 1 ||
        document.querySelector('dialog[open],.focusReader') ||
        (e.target as Element).closest(
          'nav,.side,select,input,textarea,.toolbar,dialog,.lookupBar,footer,[contenteditable=true]',
        ) ||
        window.getSelection()?.isCollapsed === false
      )
        return
      const t = e.touches[0]
      if (t.clientX > 26 && t.clientX < window.innerWidth - 26) finger = t
    }
    const move = (e: TouchEvent) => {
      if (!finger) return
      const current = e.touches[0]
      if (e.touches.length !== 1 || current.identifier !== finger.identifier || window.scrollY > 1)
        return cancel()
      const y = current.clientY - finger.clientY,
        x = Math.abs(current.clientX - finger.clientX)
      if (y < -3 || (x > 8 && x > y * 0.7)) return cancel()
      if (y < 4) {
        distance = 0
        drag(0)
        return
      }
      if (e.cancelable) e.preventDefault()
      distance = Math.min(120, y)
      drag(distance)
    }
    const release = () => {
      if (finger && distance >= 80 && !document.querySelector('dialog[open]')) {
        report('')
        start(true)
        cloud.refresh()
      }
      cancel()
    }
    document.addEventListener('touchstart', down, { passive: true })
    document.addEventListener('touchmove', move, { passive: false })
    document.addEventListener('touchcancel', cancel)
    document.addEventListener('touchend', release)
    return () => {
      document.removeEventListener('touchstart', down)
      document.removeEventListener('touchmove', move)
      document.removeEventListener('touchcancel', cancel)
      document.removeEventListener('touchend', release)
    }
  }, [pending, cloud.refresh])
  if (!amount && !pending && !result) return null
  return (
    <div
      role="status"
      className="pullSync"
      style={{ transform: 'translate(-50%,' + (amount ? amount * 0.55 - 28 : 12) + 'px)' }}
    >
      {amount ? (
        <>
          <ArrowDown size={18} style={{ transform: amount >= 80 ? 'rotate(180deg)' : '' }} />
          {amount >= 80 ? 'Release to sync' : 'Pull to sync'}
        </>
      ) : pending ? (
        <>
          <RefreshCw size={18} />
          Syncing…
        </>
      ) : (
        <>
          {result === 'Synced' ? <Check size={18} /> : <WifiOff size={18} />}
          {result}
        </>
      )}
    </div>
  )
}

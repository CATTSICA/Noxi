'use client'
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { animateNumber } from './number-motion'

const number = new Intl.NumberFormat('en-GB')

// Keep the final value in the accessibility tree. Only the decorative copy
// changes each frame, so assistive technology announces a single update.
export function Count({
  value, format = number.format, enter = false,
}: {
  value: number
  format?: (n: number) => string
  enter?: boolean
}) {
  const current = useRef(enter ? 0 : value)
  const visual = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const node = visual.current
    if (!node) return
    return animateNumber(current.current, value, (n) => {
      current.current = n
      const next = format(n)
      if (node.textContent !== next) node.textContent = next
    })
  }, [value, format])
  return (
    <bdi className="statValue">
      <bdi className="motionSr">{format(value)}</bdi>
      <bdi ref={visual} aria-hidden="true">{format(value)}</bdi>
    </bdi>
  )
}

export function BusyMark() {
  return <i className="busyMark" aria-hidden="true"><i /><i /><i /></i>
}

export function Placeholder({ label, lines = 1 }: { label: string; lines?: number }) {
  return (
    <span className={'placeholderText' + (lines > 1 ? ' multiline' : '')}>
      <span className="motionSr">{label}</span>
      {Array.from({ length: lines }, (_, n) => <i key={n} className="skLine" aria-hidden="true" />)}
    </span>
  )
}

// Noxi's favicon with the eyes and pupils grouped for the reading animation.
export function LoadingCat() {
  return (
    <svg className="loadingCat" viewBox="0 0 128 128" aria-hidden="true">
      <path fill="#14131d" d="M17 53Q14 31 16 15Q17 8 24 11Q34 15 46 27Q63 23 82 27Q94 15 104 11Q111 8 112 15Q114 31 111 53Q120 68 117 85C113 107 93 115 64 115S15 107 11 85Q8 68 17 53Z"/>
      <path fill="#f3a5ab" d="M24 42Q22 31 23 19Q33 24 39 31Q30 35 24 42 M104 42Q106 31 105 19Q95 24 89 31Q98 35 104 42"/>
      <path fill="#262532" d="M17 64C24 39 45 30 64 30S104 39 111 64Q99 45 76 48Q64 50 52 48Q29 45 17 64"/>
      {[40, 88].map((x) => (
        <g key={x} transform={'translate(' + x + ' 68)'}>
          <g className="catBlink">
            <ellipse rx="17.5" ry="19" fill="#ffda38" />
            <g className="catGaze">
              <ellipse rx="10" ry="14.5" cx={x === 40 ? 2 : -2} fill="#101019" />
              <circle cx="-3" cy="-7" r="4" fill="white" />
              <circle cx="4" cy="6" r="1.7" fill="#fff3c8" />
            </g>
          </g>
        </g>
      ))}
      <path fill="none" stroke="#f8d3c4" strokeWidth="2.8" strokeLinecap="round" d="M64 88v3q-6 8-11 2m11-2q6 8 11 2"/>
      <path fill="#ffa8aa" d="M59 85q0-2 5-2t5 2q0 2-5 5-5-3-5-5"/>
      <g stroke="#50475f" strokeLinecap="round" strokeWidth="3.3" fill="none">
        <path d="M24 85L5 82m21 10L8 96m96-11 19-3m-21 10 18 4"/>
      </g>
    </svg>
  )
}

export function LoadingPage({ reader = false, children }: { reader?: boolean; children: ReactNode }) {
  return (
    <div className={'loadingPage' + (reader ? ' openingText' : '')}>
      <div role="status" className="loadingNoxi"><LoadingCat />{children}</div>
      <div className="skGrid" aria-hidden="true">
        <div className="panel skPrimary">
          <i className="skLine skTitle" />
          <Placeholder label="" lines={reader ? 5 : 3} />
          {reader && <Placeholder label="" lines={5} />}
          <i className="skLine skAction" />
        </div>
        <div className="panel">
          <i className="skLine skTitle" />
          <Placeholder label="" lines={4} />
        </div>
        {!reader && [0, 1].map((n) => (
          <div className="panel" key={n}>
            <i className="skLine skTitle" />
            <Placeholder label="" lines={3} />
          </div>
        ))}
      </div>
    </div>
  )
}

export function SuccessMark() {
  return (
    <svg className="successMark" aria-hidden="true" viewBox="0 0 40 40" fill="none">
      <circle cx="20" cy="20" r="13" fill="#bff3dd" />
      <path d="m14 20 4 4 8-9" pathLength="1" stroke="#146451" strokeWidth="3"
        strokeLinecap="round" strokeLinejoin="round" />
      <g fill="#ffc44c">
        <circle cx="7" cy="7" r="2" /><circle cx="34" cy="31" r="2" />
        <path d="m32 1 1.6 4.4L38 7l-4.4 1.6L32 13l-1.6-4.4L26 7l4.4-1.6Z" />
        <path d="m6 27 1.2 3.8L11 32l-3.8 1.2L6 37l-1.2-3.8L1 32l3.8-1.2Z" />
      </g>
    </svg>
  )
}

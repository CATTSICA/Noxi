'use client'
import { Placeholder } from './motion'
import { useEffect, useMemo, useState, useRef, type ReactNode } from 'react'
import { Languages, Columns2, Rows2, RotateCcw } from 'lucide-react'
import { cached, translate, type Line, type Word, type Store } from './model'
import { normalize } from './story'
import { Dialog } from './noxi'
import { useEnglishLookup } from './english-lookup'

// Keep original offsets so that the reader’s word selections and bookmarks never change.
export function passages(lines: Line[], text: string) {
  const rows: Line[] = []
  for (const line of lines) {
    if (line.end - line.start < 340) {
      rows.push(line)
      continue
    }
    let start = line.start,
      words: Word[] = []
    for (const w of line.words) {
      const prev = words.at(-1)
      if (prev && w.s !== prev.s && w.start - start > 175) {
        rows.push({ start, end: w.start, words })
        words = []
        start = w.start
      }
      words.push(w)
    }
    rows.push({ start, end: line.end, words })
  }
  return rows.map((line) => ({ line, ro: text.slice(line.start, line.end).trim() }))
}
export function BilingualToggle({
  on,
  toggle,
  starter,
}: {
  on: boolean
  toggle: () => void
  starter: boolean
}) {
  const [confirm, ask] = useState(false)
  return (
    <>
      <button
        className={'tool bilingualSwitch' + (on ? ' picked' : '')}
        aria-pressed={on}
        onClick={() => (on || starter ? toggle() : ask(true))}
      >
        <Languages />
        Bilingual
      </button>
      {confirm && (
        <Dialog title="Read in two languages" close={() => ask(false)}>
          <p>
            Romanian and English will appear together. Noxi uses saved meanings and its glossary
            first, then sends untranslated passages on each page you open to MyMemory. English
            selections may also go there to find a Romanian match.
          </p>
          <p>
            Noxi reuses translations across books and devices for up to 90 days to save your daily
            MyMemory allowance.
          </p>
          <div className="row end">
            <button className="outline" onClick={() => ask(false)}>
              Cancel
            </button>
            <button
              className="primary"
              onClick={() => {
                ask(false)
                toggle()
              }}
            >
              Turn on bilingual
            </button>
          </div>
        </Dialog>
      )}
    </>
  )
}
export function Parallel({
  lines,
  text,
  render,
  reset,
  setLayout,
  study,
  db,
  id,
  page,
  hidden,
}: {
  lines: Line[]
  text: string
  render: (line: Line, starts?: number[], context?: boolean) => ReactNode
  reset: () => void
  setLayout: (layout: 'stacked' | 'columns') => void
  study: (a: number, b: number) => void
  db: Store
  id: string
  page: number
  hidden: boolean
}) {
  // Buffered pages in scroll mode must not consume translation quota off screen.
  const region = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting))
    observer.observe(region.current!)
    return () => observer.disconnect()
  }, [])
  const rows = useMemo(() => passages(lines, text), [lines, text])
  // Continue to read pages stored by earlier versions. New results are cached by text.
  const key = 'lumi-parallel-v1:' + id + ':' + page
  const layout = db['prefs:parallelLayout']
  const stacked = layout ? layout === 'stacked' : window.matchMedia('(max-width: 580px)').matches
  const [values, set] = useState<Record<number, string>>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) || '{}') || {}
    } catch {
      return {}
    }
  })
  const [failure, fail] = useState('')
  const english = rows.map(
    ({ ro }, i) =>
      db[`word:${normalize(ro)}`]?.en || cached(ro) || values[i] || (!/\p{L}/u.test(ro) ? ro : ''),
  )
  const lookup = useEnglishLookup({ rows, text, english, db, hidden, reset, study })
  const missing = english.findIndex((e, i) => !e && rows[i].ro)
  const next = rows[missing]?.ro
  useEffect(() => {
    if (!visible || hidden || failure || !next) return
    let active = true
    translate(next)
      .then((en) => {
        if (!active) return
        if (!en.trim()) throw Error()
        set((previous) => ({ ...previous, [missing]: en }))
      })
      .catch((e) => {
        if (active)
          fail(
            e?.message === 'Daily limit reached'
              ? 'MyMemory’s daily limit was reached. Try again tomorrow.'
              : 'English translation unavailable. Check your connection and try again.',
          )
      })
    return () => {
      active = false
    }
  }, [next, missing, key, values, failure, hidden, visible])
  return (
    <div ref={region} className={'parallel' + (stacked ? ' stacked' : '')}>
      <div className="parallelBar row spread" lang="en">
        <strong>Romanian &amp; English</strong>
        <div className="tabs">
          <button
            title="Side by side"
            aria-label="Side by side"
            aria-pressed={!stacked}
            className={stacked ? '' : 'active'}
            onClick={() => setLayout('columns')}
          >
            <Columns2 />
          </button>
          <button
            title="Stacked"
            aria-label="Stacked"
            aria-pressed={stacked}
            className={stacked ? 'active' : ''}
            onClick={() => setLayout('stacked')}
          >
            <Rows2 />
          </button>
        </div>
      </div>
      {!hidden && (
        <div lang="en" className="lookupHelp">
          Tap an English word to find it in Romanian. Drag across a phrase or tap the first word,
          choose <b>Phrase</b> and tap the last.
        </div>
      )}
      {lookup.toolbar}
      {hidden ? (
        <div className="parallelNotice" lang="en">
          English is hidden while you practise in Notepad.
        </div>
      ) : failure ? (
        <div role="alert" lang="en" className="parallelNotice">
          {failure}{' '}
          <button className="link" onClick={() => fail('')}>
            <RotateCcw />
            Retry
          </button>
        </div>
      ) : null}
      {rows.map(({ line }, i) => (
        <div className="pair" key={line.start}>
          <p>{render(line, lookup.starts, lookup.context)}</p>
          <p className="parallelEnglish" lang="en">
            {hidden ? (
              '•••'
            ) : english[i] ? (
              lookup.renderEnglish(i)
            ) : failure ? (
              <button className="link" onClick={() => fail('')}>
                Retry translation
              </button>
            ) : (
              <Placeholder label={missing === i ? 'Translating…' : 'Waiting for translation…'} />
            )}
          </p>
        </div>
      ))}
    </div>
  )
}

'use client'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Languages, Columns2, Rows2, RotateCcw, LoaderCircle } from 'lucide-react'
import { cached, translate, type Line, type Word, type Store } from './model'
import { normalize } from './story'
import { Dialog } from './lumi'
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
            Romanian and English will appear together. Lumi uses saved meanings and its glossary first,
            then sends untranslated passages on each page you open to MyMemory. English selections may
            also go there to find a Romanian match.
          </p>
          <p>
            MyMemory has a daily limit. Lumi keeps translations in this browser so you can reread them.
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
  study: (a: number, b: number) => void
  db: Store
  id: string
  page: number
  hidden: boolean
}) {
  const rows = useMemo(() => passages(lines, text), [lines, text])
  const key = 'lumi-parallel-v1:' + id + ':' + page
  const [stacked, stack] = useState(() => window.matchMedia('(max-width: 580px)').matches)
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
    if (hidden || failure || !next) return
    let active = true
    translate(next)
      .then((en) => {
        if (!active) return
        if (!en.trim()) throw Error()
        const result = { ...values, [missing]: en }
        set(result)
        try {
          // Limit the page cache to leave space for unsynced vocabulary and notes.
          const index = 'lumi-parallel-recent'
          const recent: string[] = JSON.parse(localStorage.getItem(index) || '[]').filter(
            (k: unknown) => typeof k === 'string' && k.startsWith('lumi-parallel-v1:') && k !== key,
          )
          recent.push(key)
          while (recent.length > 60) localStorage.removeItem(recent.shift()!)
          localStorage.setItem(index, JSON.stringify(recent))
          localStorage.setItem(key, JSON.stringify(result))
        } catch {}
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
  }, [next, missing, key, values, failure, hidden])
  return (
    <div className={'parallel' + (stacked ? ' stacked' : '')}>
      <div className="parallelBar row spread" lang="en">
        <strong>Romanian &amp; English</strong>
        <div className="tabs">
          <button
            title="Side by side"
            aria-label="Side by side"
            aria-pressed={!stacked}
            className={stacked ? '' : 'active'}
            onClick={() => stack(false)}
          >
            <Columns2 />
          </button>
          <button
            title="Stacked"
            aria-label="Stacked"
            aria-pressed={stacked}
            className={stacked ? 'active' : ''}
            onClick={() => stack(true)}
          >
            <Rows2 />
          </button>
        </div>
      </div>
      {!hidden && (
        <div lang="en" className="lookupHelp">
          Tap an English word to find it in Romanian. Drag across a phrase or tap the first word, choose{' '}
          <b>Phrase</b> and tap the last.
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
            ) : missing === i ? (
              <span className="row translating">
                <LoaderCircle className="spin" />
                Translating…
              </span>
            ) : (
              '…'
            )}
          </p>
        </div>
      ))}
    </div>
  )
}

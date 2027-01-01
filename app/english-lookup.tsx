'use client'
import { Placeholder } from './motion'
import { useEffect, useRef, useState, useMemo, type ReactNode } from 'react'
import { X, TextSelect, ArrowRight } from 'lucide-react'
import { parsePage, type Line, type Store } from './model'
import { locateRomanian, type LinkResult } from './alignment'
type Range = { row: number; from: number; to: number }
type Hit = Range & { query: string; answer?: LinkResult | null }
type Row = { line: Line; ro: string }
export function useEnglishLookup({
  rows,
  text,
  english,
  db,
  hidden,
  reset,
  study,
}: {
  rows: Row[]
  text: string
  english: string[]
  db: Store
  hidden: boolean
  reset: () => void
  study: (start: number, end: number) => void
}) {
  const [hit, display] = useState<Hit | null>(null)
  const [extend, expand] = useState(false)
  const [drag, dragging] = useState<Range | null>(null)
  const mouseDown = useRef(false)
  const moving = useRef<Range | null>(null)
  const version = useRef(0)
  const bar = useRef<HTMLDivElement>(null)
  const parts = useMemo(() => english.map((e) => parsePage(e).words), [JSON.stringify(english)])
  function clear() {
    version.current++
    expand(false)
    display(null)
    moving.current = null
    dragging(null)
  }
  function pick(row: number, from: number, to: number) {
    const first = Math.min(from, to),
      last = Math.max(from, to)
    const words = parts[row]
    if (!words?.[first] || !words[last]) return
    reset()
    const query = english[row].slice(words[first].start, words[last].end)
    const current = { row, from: first, to: last, query }
    const seq = ++version.current
    display(current)
    expand(false)
    locateRomanian(text, rows[row].line, english[row], first, last, db).then((answer) => {
      if (version.current === seq) display({ ...current, answer })
    })
  }
  const finish = useRef(pick)
  finish.current = pick
  useEffect(() => {
    function up() {
      const range = moving.current
      if (!range) return
      moving.current = null
      dragging(null)
      finish.current(range.row, range.from, range.to)
    }
    function cancelDrag() {
      moving.current = null
      dragging(null)
    }
    function outside(e: PointerEvent) {
      const target = e.target as Element
      if (e.pointerType === 'touch' && !target.closest('button,[role=button],input,textarea')) return
      if (!target.closest('.englishWord,.lookupBar,.parallelBar')) clear()
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') clear()
    }
    document.addEventListener('pointerdown', outside)
    window.addEventListener('pointerup', up)
    window.addEventListener('blur', clear)
    window.addEventListener('pointercancel', cancelDrag)
    window.addEventListener('keydown', escape)
    return () => {
      version.current++
      document.removeEventListener('pointerdown', outside)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('blur', clear)
      window.removeEventListener('pointercancel', cancelDrag)
      window.removeEventListener('keydown', escape)
    }
  }, [])
  const selectedEnglish = hit ? english[hit.row] : ''
  useEffect(() => {
    if (hidden || !selectedEnglish) clear()
  }, [hidden, selectedEnglish])
  const answer = hit?.answer
  const context = answer?.kind === 'sentence' || answer?.kind === 'passage'
  const starts = answer?.starts
  useEffect(() => {
    if (!starts?.length && !extend) return
    const frame = requestAnimationFrame(() => {
      const word = document.querySelector<HTMLElement>(
        extend ? '.linkedEnglish' : '[data-at="' + starts?.[0] + '"]',
      )
      if (!word || !bar.current) return
      const box = word.getBoundingClientRect()
      const bottom = bar.current.getBoundingClientRect().top - 18
      if (box.top < 94 || box.bottom > bottom) window.scrollBy(0, box.top - Math.max(100, bottom * 0.4))
    })
    return () => cancelAnimationFrame(frame)
  }, [starts, extend])
  function renderEnglish(row: number) {
    const spans: ReactNode[] = []
    const selection = drag || hit
    const value = english[row]
    let cursor = 0
    parts[row].forEach((w, i) => {
      const lit =
        selection?.row === row &&
        i >= Math.min(selection.from, selection.to) &&
        i <= Math.max(selection.from, selection.to)
      const anchor = extend && hit?.row === row ? hit.from : i
      spans.push(
        value.slice(cursor, w.start),
        <span
          key={w.start}
          className={'englishWord' + (lit ? ' linkedEnglish' : '')}
          role="button"
          aria-pressed={lit}
          tabIndex={0}
          onPointerDown={(e) => {
            mouseDown.current = e.pointerType === 'mouse'
            if (!mouseDown.current || e.button !== 0) return
            e.preventDefault()
            moving.current = { row, from: anchor, to: i }
            dragging(moving.current)
          }}
          onPointerEnter={(e) => {
            if (e.pointerType !== 'mouse' || moving.current?.row !== row) return
            moving.current = { ...moving.current, to: i }
            dragging(moving.current)
          }}
          onClick={(e) => {
            if (e.detail === 0 || !mouseDown.current) pick(row, anchor, i)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              pick(row, e.shiftKey && hit?.row === row ? hit.from : anchor, i)
            }
          }}
        >
          {w.raw}
        </span>,
      )
      cursor = w.end
    })
    spans.push(value.slice(cursor))
    return spans
  }
  const contiguous =
    !!answer &&
    !context &&
    rows[hit!.row].line.words.filter(
      (w) => w.start >= Math.min(...answer.starts) && w.start <= Math.max(...answer.starts),
    ).length === answer.starts.length
  const toolbar = hit && !hidden && (
    <div className="lookupBar" ref={bar} lang="en">
      <div className="lookupPair" role="status">
        {extend ? (
          <strong>Tap the last English word in this passage</strong>
        ) : (
          <>
            <span title={hit.query}>{hit.query}</span>
            <ArrowRight />
            {answer === undefined ? (
              <strong>
                <Placeholder label="Finding match…" />
              </strong>
            ) : !answer ? (
              <strong>No Romanian words here</strong>
            ) : (
              <div>
                {context ? (
                  <>
                    <small>No exact match</small>
                    <strong>{answer.kind === 'sentence' ? 'Sentence' : 'Passage'} highlighted</strong>
                  </>
                ) : (
                  <>
                    {answer.kind === 'likely' && <small>Likely match</small>}
                    <strong lang="ro" title={answer.quote}>
                      {answer.quote}
                    </strong>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </div>
      <div className="lookupActions">
        <button className="lookupPhrase" aria-pressed={extend} onClick={() => expand(!extend)}>
          <TextSelect />
          {extend ? 'Cancel' : 'Phrase'}
        </button>
        {!extend && contiguous && answer && (
          <button
            onClick={() => {
              study(Math.min(...answer.starts), Math.max(...answer.starts))
              clear()
            }}
          >
            Study
          </button>
        )}
        <button className="closeLookup" aria-label="Close English lookup" onClick={clear}>
          <X />
        </button>
      </div>
    </div>
  )
  return { toolbar, renderEnglish, starts: hidden ? undefined : starts, context }
}

'use client'
import { BusyMark, Count, SuccessMark } from './motion'
import { useMemo, useRef, useState, Fragment } from 'react'
import { BookOpen, ChevronDown, ClipboardPenLine, Pilcrow } from 'lucide-react'
import { Dialog } from './noxi'
import { grade, type Difference } from './grading'
import { type Line, type Store, cached, translate, parsePage } from './model'
import { normalize } from './story'
import { passages } from './parallel'

function Highlights({
  text,
  changes,
  side,
}: {
  text: string
  changes: Difference[]
  side: 'attempt' | 'reference'
}) {
  let cursor = 0
  return (
    <div className={'markedText ' + side}>
      {changes.map((change, i) => {
        const { start, end } = change[side]
        const before = text.slice(cursor, start)
        cursor = end
        return (
          <Fragment key={i}>
            {before}
            {(start !== end || side === 'attempt') && (
              <mark title={change.reason}>
                {text.slice(start, end) || '…'}
                <sup>{i + 1}</sup>
              </mark>
            )}
          </Fragment>
        )
      })}
      {text.slice(cursor)}
    </div>
  )
}

type Props = {
  page: number
  offset: number
  body: string
  lines: Line[]
  current: string
  at: number
  db: Store
  id: string
}

export function TranslationTest({ page, offset, body, lines, current, at, db, id }: Props) {
  const [open, show] = useState(false)
  const [full, scope] = useState(false)
  const [index, select] = useState(0)
  const [drafts, save] = useState<Record<number, string>>({})
  const [result, setResult] = useState<ReturnType<typeof grade> | null>(null)
  const [busy, checking] = useState(false)
  const [error, fail] = useState('')
  const request = useRef(0)
  const paragraphs = useMemo(() => lines.filter((line) => line.words.length), [lines])
  const rows = useMemo(() => passages(lines, current), [lines, current])
  const selected = paragraphs[index]
  const key = full ? -1 : index
  const draft = drafts[key] || ''
  // A reader page may start or end partway through a paragraph.
  const part = current.slice(selected?.start, selected?.end).trim()
  const source = useMemo(() => {
    if (full || !selected) return current
    const start = body.lastIndexOf('\n', offset + selected.start) + 1
    const end = body.indexOf('\n', offset + selected.end)
    return body.slice(start, end < 0 ? undefined : end).trim()
  }, [selected, body, current, offset, full])
  const extended = !full && source !== part
  function reset() {
    fail('')
    setResult(null)
    document.querySelector('.testBody')?.closest('dialog')?.scrollTo(0, 0)
  }
  async function check() {
    const run = ++request.current
    checking(true)
    fail('')
    try {
      let saved: Record<number, string> = {}
      try {
        saved =
          JSON.parse(localStorage.getItem('lumi-parallel-v1:' + id + ':' + page) || '{}') || {}
      } catch {}
      const pairs = []
      const chunks = extended ? passages(parsePage(source).lines, source) : rows
      for (const [i, { ro, line }] of chunks.entries()) {
        if (run !== request.current) return
        if (!full && !extended && (line.start < selected.start || line.end > selected.end)) continue
        if (!ro) continue
        const en =
          db[`word:${normalize(ro)}`]?.en ||
          cached(ro) ||
          (!extended && saved[i]) ||
          (/\p{L}/u.test(ro) ? await translate(ro) : ro)
        if (!en.trim()) throw Error()
        pairs.push({ ro, en })
      }
      if (run !== request.current) return
      setResult(grade(draft, pairs))
      document.querySelector('.testBody')?.closest('dialog')?.scrollTo(0, 0)
    } catch (e) {
      if (run === request.current)
        fail(
          (e as Error).message === 'Daily limit reached'
            ? 'MyMemory’s daily limit was reached. Try again tomorrow.'
            : 'Couldn’t load the English reference. Check your connection and try again.',
        )
    } finally {
      if (run === request.current) checking(false)
    }
  }
  if (!paragraphs.length) return null
  return (
    <>
      <button
        className="tool testLaunch"
        onClick={() => {
          const here = paragraphs.findIndex((p) => p.start <= at && p.end > at)
          if (here >= 0 && !drafts[key]) select(here)
          show(true)
        }}
      >
        <ClipboardPenLine />
        Translation test
      </button>
      {open && (
        <Dialog
          title="Translation test"
          close={() => {
            request.current++
            checking(false)
            show(false)
          }}
        >
          <div className="testBody">
            <div className="tabs">
              <button
                disabled={busy}
                className={full ? '' : 'active'}
                aria-pressed={!full}
                onClick={() => {
                  if (full) {
                    reset()
                    scope(false)
                  }
                }}
              >
                <Pilcrow />
                Paragraph
              </button>
              <button
                disabled={busy}
                className={full ? 'active' : ''}
                aria-pressed={full}
                onClick={() => {
                  if (!full) {
                    reset()
                    scope(true)
                  }
                }}
              >
                <BookOpen />
                Whole page
              </button>
            </div>
            {!full && paragraphs.length > 1 && (
              <div className="testSelect">
                <select
                  aria-label="Choose paragraph"
                  disabled={busy}
                  value={index}
                  onChange={(e) => {
                    reset()
                    select(+e.target.value)
                  }}
                >
                  {paragraphs.map((line, i) => (
                    <option key={i} value={i}>
                      Paragraph {i + 1} · {current.slice(line.start, line.end).slice(0, 55)}…
                    </option>
                  ))}
                </select>
                <ChevronDown size={18} />
              </div>
            )}
            {result && (
              <div className="testScore" role="status">
                <strong><Count value={result.score} enter />%</strong>
                <div>
                  <b>{!result.changes.length && <SuccessMark />} Estimated accuracy</b>
                  <div>
                    {result.changes.length
                      ? 'Review the numbered differences below.'
                      : 'Your wording matches the reference.'}
                  </div>
                </div>
              </div>
            )}
            <section>
              <h3>Romanian · {extended ? 'Full paragraph across pages' : 'Page ' + (page + 1)}</h3>
              <div className="testSource" lang="ro" tabIndex={0} key={key}>
                {source}
              </div>
            </section>
            {!result ? (
              <>
                <label className="field">
                  Your English translation
                  <textarea
                    rows={full ? 8 : 5}
                    lang="en"
                    maxLength={Math.max(12000, source.length * 3)}
                    placeholder={full ? 'Translate the entire page…' : 'Translate the paragraph…'}
                    value={draft}
                    readOnly={busy}
                    onChange={(e) => save({ ...drafts, [key]: e.target.value })}
                  />
                </label>
                {id !== 'cluj' && (
                  <small>
                    Noxi sends untranslated Romanian passages to MyMemory when you check. Your
                    answer stays in this browser.
                  </small>
                )}
                {error && (
                  <div role="alert" className="error">
                    {error}
                  </div>
                )}
                <button
                  className="primary"
                  disabled={busy || !/[\p{L}\d]/u.test(draft)}
                  onClick={check}
                >
                  {busy ? (
                    <>
                      <BusyMark />
                      Checking translation…
                    </>
                  ) : (
                    'Check translation'
                  )}
                </button>
              </>
            ) : (
              <>
                <section>
                  <h3>Your translation</h3>
                  <Highlights text={draft} side="attempt" changes={result.changes} />
                </section>
                <section>
                  <h3>Suggested translation</h3>
                  <Highlights text={result.reference} side="reference" changes={result.changes} />
                </section>
                {!!result.changes.length && (
                  <section>
                    <h3>What to review</h3>
                    <ol>
                      {result.changes.map((c, i) => (
                        <li key={i}>
                          <b>{c.label}</b> · {c.reason}
                        </li>
                      ))}
                    </ol>
                  </section>
                )}
                <div className="row end">
                  <button className="outline" onClick={reset}>
                    Edit answer
                  </button>
                  <button
                    className="primary"
                    onClick={() => {
                      save({ ...drafts, [key]: '' })
                      reset()
                    }}
                  >
                    Try again
                  </button>
                </div>
              </>
            )}
            <small>
              Accuracy compares your wording with one English translation. It ignores case and
              punctuation and accepts some synonyms. Other valid translations may score lower.
            </small>
          </div>
        </Dialog>
      )}
    </>
  )
}

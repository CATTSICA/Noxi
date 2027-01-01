'use client'
import { useMemo, useState } from 'react'
import { BookOpen, ChevronRight, NotebookPen, Plus, Trash2 } from 'lucide-react'
import { Dialog, SearchBox, useText, type Shared } from './noxi'
import { Why, WordInfo } from './word-info'
import { AudioPrompt } from './audio-prompt'
import { browse, dictionaryIndex, keepSense, meanings, type Entry } from './lexicon'
import { levels, parsePage, splitPages, translate, type Book } from './model'
import { gloss, normalize } from './story'
import { pageFor } from './reading-window'

function Sentence({ text, term, at }: { text: string; term: string; at?: number }) {
  const pos = at ?? text.toLocaleLowerCase('ro').indexOf(term.toLocaleLowerCase('ro'))
  return (
    <p lang="ro">
      {pos < 0 ? (
        text
      ) : (
        <>
          {text.slice(0, pos)}
          <mark>{text.slice(pos, pos + term.length)}</mark>
          {text.slice(pos + term.length)}
        </>
      )}
    </p>
  )
}

function Occurrences({
  book,
  hits,
  entry,
  p,
}: {
  book: Book
  hits: Set<number>
  entry: Entry
  p: Shared
}) {
  const { body, error, retry } = useText(book.id)
  const [limit, setLimit] = useState(5)
  const examples = useMemo(() => {
    if (!body) return []
    const starts: number[] = []
    const pages = splitPages(body, starts, book.chapters)
    const result = []
    let page = -1,
      parsed: ReturnType<typeof parsePage> | undefined
    const seen = new Set<number>()
    for (const offset of [...hits].sort((a, b) => a - b)) {
      const index = pageFor(starts, offset)
      if (page !== index) {
        page = index
        parsed = parsePage(pages[page])
      }
      const at = offset - starts[page]
      const selection = parsed?.pick(at)
      if (!selection || normalize(selection.q) !== entry.key) continue
      const origin = offset - (selection.contextAt ?? 0)
      if (seen.has(origin)) continue
      seen.add(origin)
      result.push({ ...selection, at, page })
      if (result.length > limit) break
    }
    return result
  }, [body, hits, book, entry.key, limit])
  if (error)
    return (
      <button className="link" onClick={retry}>
        Retry loading sentences
      </button>
    )
  if (!body) return <p>Loading sentences…</p>
  return (
    <>
      {examples.slice(0, limit).map((s) => (
        <div className="lexQuote" key={s.page + '-' + s.at}>
          <Sentence text={s.context} term={s.q} at={s.contextAt} />
          <Why word={entry.key} context={s.context} contextAt={s.contextAt} />
          <button
            className="link"
            onClick={() =>
              p.open(book, {
                page: s.page,
                at: s.at,
                label: s.context,
                when: Date.now(),
              })
            }
          >
            Open page {s.page + 1} <ChevronRight size={16} />
          </button>
        </div>
      ))}
      {examples.length > limit && (
        <button className="link" onClick={() => setLimit(limit + 5)}>
          More sentences
        </button>
      )}
    </>
  )
}

function Source({ book, hits, entry, p }: { book: Book; hits: Set<number>; entry: Entry; p: Shared }) {
  const [open, toggle] = useState(false)
  return (
    <details onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>
        {book.title} · {hits.size} {hits.size === 1 ? 'place' : 'places'}
      </summary>
      {open && <Occurrences {...{ book, hits, entry, p }} />}
    </details>
  )
}

function Definition({ entry, p, close }: { entry: Entry; p: Shared; close(): void }) {
  const [meaning, setMeaning] = useState('')
  const [adding, add] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  const [example, choose] = useState(0)
  const selected = entry.senses[example] || entry.senses[0]
  const suggestion = gloss(entry.key)
  return (
    <Dialog title="Dictionary" close={close}>
      <div className="lexHead">
        <div className="voiceTitle">
          <h3 lang="ro">{entry.text}</h3>
          <AudioPrompt text={entry.text} variant="word" />
        </div>
        {entry.card && <small>{levels[entry.card.level]} · Saved in vocabulary</small>}
        <WordInfo
          text={entry.text}
          counts={p.encounters}
          context={selected?.context}
          contextAt={selected?.contextAt}
          english={selected?.en || suggestion}
        />
      </div>
      <section className="lexSection">
        <h3>Meanings &amp; examples</h3>
        {entry.senses.map((s, i) => (
          <div className="lexQuote" key={s.id || 'card'}>
            <div className="row spread">
              <strong>{s.en || 'No saved translation'}</strong>
              {s.id && (
                <button
                  className="icon"
                  aria-label={'Remove meaning ' + s.en}
                  onClick={() => {
                    if (window.confirm('Remove this saved meaning from your dictionary?')) {
                      choose(0)
                      p.cloud.write(s.id as `example:${string}`, null)
                    }
                  }}
                >
                  <Trash2 size={16} />
                </button>
              )}
            </div>
            {s.context && <Sentence term={s.text} text={s.context} at={s.contextAt} />}
            {s.book && <small>{p.books.find((b) => b.id === s.book)?.title || 'Previous book'}</small>}
            {s.context && entry.senses.length > 1 && (
              <button className="link" aria-pressed={selected === s} onClick={() => choose(i)}>
                {selected === s ? 'Selected for grammar' : 'Use this example for grammar'}
              </button>
            )}
          </div>
        ))}
        {!meanings(entry).length && suggestion && <p>Glossary suggestion · {suggestion}</p>}
        {!adding ? (
          <button
            className="link"
            onClick={() => {
              add(true)
              fail('')
              setMeaning(meanings(entry).length ? '' : suggestion)
            }}
          >
            <Plus size={17} /> Add meaning
          </button>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (!meaning.trim()) return
              if (!meanings(entry).includes(meaning.trim()))
                keepSense(p.cloud, { text: entry.text, book: '', context: '', en: meaning.trim() })
              add(false)
              setMeaning('')
            }}
          >
            <label className="field">
              English meaning
              <input
                maxLength={4000}
                disabled={busy}
                value={meaning}
                onChange={(e) => setMeaning(e.target.value)}
              />
            </label>
            {error && <small role="alert">{error}</small>}
            <div className="row spread">
              <button
                type="button"
                className="link"
                disabled={busy}
                onClick={async () => {
                  setBusy(true)
                  fail('')
                  try {
                    setMeaning(await translate(entry.text))
                  } catch {
                    fail('Unable to translate right now. You can type a meaning instead.')
                  } finally {
                    setBusy(false)
                  }
                }}
              >
                {busy ? 'Looking up…' : 'Look up'}
              </button>
              <button className="primary" disabled={!meaning.trim() || busy}>
                Save meaning
              </button>
            </div>
          </form>
        )}
      </section>
      {!!entry.sources.size && (
        <section className="lexSection">
          <h3>From your reading</h3>
          {p.books.map((book) => {
            const hits = entry.sources.get(book.id)
            return hits ? <Source key={book.id} {...{ book, hits, entry, p }} /> : null
          })}
        </section>
      )}
      <label className="field">
        Personal note
        <textarea
          rows={3}
          maxLength={8000}
          value={entry.note}
          placeholder="A memory aid, a pattern, a phrase…"
          onChange={(e) => p.cloud.write(`memo:${entry.key}`, e.target.value || null)}
        />
        <small>Changes save automatically.</small>
      </label>
      <button className="primary" onClick={close}>
        Done
      </button>
    </Dialog>
  )
}

export function PersonalDictionary(p: Shared) {
  const [query, search] = useState('')
  const [letter, jump] = useState('')
  const [filter, change] = useState('All')
  const [selected, select] = useState('')
  const [limit, show] = useState(60)
  const entries = useMemo(
    () => dictionaryIndex(p.cloud.db, p.encounters, p.words),
    [p.cloud.db, p.encounters, p.words],
  )
  const matches = useMemo(() => browse(entries, query, filter, letter), [entries, query, filter, letter])
  const letters = useMemo(
    () => [...new Set([...entries.keys()].map((k) => k[0]))].sort((a, b) => a.localeCompare(b, 'ro')),
    [entries],
  )
  const current = entries.get(selected)
  return (
    <section className="lexicon" aria-label="Personal Romanian dictionary">
      <div className="lexTools">
        <SearchBox
          value={query}
          set={(q) => {
            search(q)
            jump('')
            show(60)
          }}
          placeholder="Search words, meanings or notes"
        />
        <select
          aria-label="Dictionary filter"
          value={filter}
          onChange={(e) => {
            change(e.target.value)
            show(60)
          }}
        >
          {['All', 'Saved', 'With notes', 'Phrases'].map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </div>
      <div className="lexLetters" role="group" aria-label="Initial letter">
        {['', ...letters].map((l) => (
          <button
            key={l}
            aria-pressed={l === letter}
            onClick={() => {
              jump(l)
              show(60)
            }}
          >
            {l.toLocaleUpperCase('ro') || 'All'}
          </button>
        ))}
      </div>
      <div className="lexCount" role="status">
        <BookOpen size={17} /> {matches.length.toLocaleString('en-GB')}{' '}
        {matches.length === 1 ? 'entry' : 'entries'}
      </div>
      {!matches.length ? (
        <p>{entries.size ? 'Try another letter or search.' : 'Words appear here as you read.'}</p>
      ) : (
        <div className="panel lexList">
          {matches.slice(0, limit).map((e, i) => (
            <div key={e.key}>
              {e.key[0] !== matches[i - 1]?.key[0] && (
                <h3 lang="ro">{e.key[0].toLocaleUpperCase('ro')}</h3>
              )}
              <button className="lexRow" onClick={() => select(e.key)}>
                <span>
                  <strong lang="ro">{e.text}</strong>
                  <span>{meanings(e).join(' · ') || gloss(e.key) || 'Add a meaning'}</span>
                </span>
                {e.note && <NotebookPen size={17} aria-label="Has note" />}
                <small>{e.count ? 'Seen ' + e.count.toLocaleString('en-GB') + '×' : 'Saved'}</small>
                <ChevronRight size={18} />
              </button>
            </div>
          ))}
        </div>
      )}
      {limit < matches.length && (
        <button className="outline" onClick={() => show(limit + 60)}>
          Show more
        </button>
      )}
      {current && <Definition key={selected} entry={current} p={p} close={() => select('')} />}
    </section>
  )
}

'use client'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  BookOpen,
  Library,
  Layers,
  ChartNoAxesColumn,
  BookMarked,
  CloudCheck,
  CloudOff,
  LoaderCircle,
  Plus,
  ChevronLeft,
  Check,
  X,
  Search,
  Bookmark,
  FileText,
  Clock3,
  Globe2,
  Trash2,
  Book,
  Settings2,
  Keyboard,
  ChevronDown,
  Volume2,
  Layers3,
  PanelTop,
  Languages,
  ListFilter,
  RotateCcw,
  Pencil,
  Star,
  CalendarClock,
} from 'lucide-react'
import { useCloud, type Cloud } from './sync'
import { starter, story, normalize } from './story'
import {
  levels,
  nums,
  post,
  counts,
  coverage,
  day,
  dayBefore,
  speak,
  cached,
  translate,
  type Book as Doc,
  type Vocab,
  type Position,
} from './model'
import Reader from './reader'
import { useStudyClock, type Track } from './study-clock'
import { Experience, ActivityGrid } from './activity'
import {
  award,
  legacyCredit,
  manualRating,
  gradeCard,
  dueText,
  intervalText,
  points,
  statsFor,
  duration,
  xpLabel,
  levelProgress,
} from './progress'

import Importer from './importer'

const nav = [
  ['Library', Library],
  ['Reader', BookOpen],
  ['Vocabulary', BookMarked],
  ['Flashcards', Layers],
  ['Statistics', ChartNoAxesColumn],
] as const
type Screen = (typeof nav)[number][0]
const texts: Record<string, string> = { cluj: story }
const promises: Record<string, Promise<string> | undefined> = {}
function loadText(id: string) {
  if (texts[id]) return Promise.resolve(texts[id])
  return (promises[id] ??= fetch('/api/books?id=' + encodeURIComponent(id))
    .then(async (r) => {
      if (!r.ok || !r.headers.get('content-type')?.includes('text/plain')) throw Error()
      const s = await r.text()
      texts[id] = s
      return s
    })
    .finally(() => {
      delete promises[id]
    }))
}
function useText(id: string) {
  const [saved, save] = useState({ id, body: texts[id] || '', error: false })
  const [retry, again] = useState(0)
  useEffect(() => {
    let on = true
    loadText(id)
      .then((body) => {
        if (on) save({ id, body, error: false })
      })
      .catch(() => {
        if (on) save({ id, body: '', error: true })
      })
    return () => {
      on = false
    }
  }, [id, retry])
  return {
    body: saved.id === id ? saved.body : '',
    error: saved.id === id && saved.error,
    retry: () => again((n) => n + 1),
  }
}
const pages = nav.map(([title]) => title)
export function Dialog({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => {
      el.close()
    }
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialogbody">
        <div className="row spread">
          <h2>{title}</h2>
          <button className="icon" aria-label="Close dialog" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
function Logo() {
  return (
    <svg viewBox="0 0 46 44" width="43" height="43" fill="none" aria-hidden="true">
      <path d="M2 14q10 0 19 9v17Q14 34 2 34Z" fill="#8061d8" />
      <path d="M44 14q-10 0-19 9v17q9-6 19-6Z" fill="#6341bd" />
      <path d="M6 7q9 2 15 13Q12 12 6 12ZM40 7q-9 2-15 13 9-8 15-8Z" fill="#ab91ed" />
      <path fill="#f3a650" d="M23 0Q24 8 31 9Q24 10 23 17Q21 10 15 9Q21 8 23 0Z" />
    </svg>
  )
}
export function Flag() {
  return <span className="flag" role="img" aria-label="Romanian flag" />
}
export function SearchBox({
  value,
  set,
  placeholder,
}: {
  value: string
  set: (x: string) => void
  placeholder: string
}) {
  return (
    <label className="search">
      <Search />
      <input
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
      {value && (
        <button className="icon" aria-label="Clear search" onClick={() => set('')}>
          <X />
        </button>
      )}
    </label>
  )
}
export function LevelButtons({
  active,
  change,
  disabled = false,
  dueCard,
  betterThan = 0,
}: {
  active?: number
  change: (n: number) => void
  disabled?: boolean
  dueCard?: Vocab
  betterThan?: number
}) {
  return (
    <div className="levels">
      {nums.map((n) => (
        <button
          key={n}
          className={'level l' + n + (active === n ? ' on' : '')}
          aria-pressed={n === active}
          disabled={disabled}
          onClick={() => change(n)}
        >
          <span className="leveldot" />
          {levels[n]}
          {active === n && <Check size={16} />}
          {dueCard && <span className="interval">{intervalText(dueCard, n)}</span>}
          {n < betterThan && <span className="points">+{points[n]} XP</span>}
          <kbd>{n}</kbd>
        </button>
      ))}
    </div>
  )
}
export function Empty({
  title,
  children,
  action,
}: {
  title: string
  children: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="empty panel">
      <img src="/pisica.webp" alt="" />
      <h2>{title}</h2>
      <p>{children}</p>
      {action}
    </div>
  )
}
export function useHotkeys(choose: (n: number) => void, esc?: () => void) {
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (document.querySelector('dialog[open]') || e.metaKey || e.altKey || e.ctrlKey || e.repeat)
        return
      if ((e.target as HTMLElement)?.closest('textarea,input,select,[contenteditable]')) return
      if (/^[1-4]$/.test(e.key)) {
        choose(+e.key)
        e.preventDefault()
      }
      if (e.key === 'Escape') esc?.()
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [choose, esc])
}
export type Shared = {
  cloud: Cloud
  book: Doc
  books: Doc[]
  words: Vocab[]
  toast: (s: string) => void
  add: () => void
  go: (x: Screen) => void
  open: (book: Doc, pos?: Position) => void
  track: Track
  progress: ReturnType<typeof statsFor>
  rate: (item: Vocab, review?: boolean) => number
}
export default function ReaderApp({ owner }: { owner: string }) {
  const cloud = useCloud(owner),
    { ready, db, status, write } = cloud
  const [screen, setScreen] = useState<Screen>('Reader')
  const [doc, choose] = useState<{ id: string; pos?: Position; launch: number } | null>(null)
  const [importing, showImport] = useState(false),
    [info, showInfo] = useState(false)
  const [message, setMessage] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const toast = useCallback((s: string) => {
    setMessage(s)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setMessage(''), 3000)
  }, [])
  const books = useMemo(
    () => [
      ...(
        Object.entries(db)
          .filter(([k]) => k.startsWith('book:'))
          .map(([, v]) => v) as Doc[]
      ).sort((a, b) => b.created - a.created),
      starter,
    ],
    [db],
  )
  const words = useMemo(
    () =>
      Object.entries(db)
        .filter(([k]) => k.startsWith('word:'))
        .map(([, v]) => v as Vocab),
    [db],
  )
  const book = books.find((b) => b.id === (doc?.id || db['current:id'])) || starter
  const { body, error, retry } = useText(book.id)
  useEffect(() => {
    if (ready && !doc) choose({ id: book.id, launch: 0 })
  }, [ready, doc, book.id])
  useEffect(() => {
    const hash = () => {
      const hit = pages.find((p) => p.toLowerCase() === location.hash.slice(1))
      setScreen(hit || 'Reader')
      window.scrollTo(0, 0)
    }
    hash()
    window.addEventListener('hashchange', hash)
    return () => window.removeEventListener('hashchange', hash)
  }, [])
  const go = (s: Screen) => {
    if (s !== 'Reader') choose((prev) => (prev?.pos ? { ...prev, pos: undefined } : prev))
    if ('speechSynthesis' in window) window.speechSynthesis.cancel()
    setScreen(s)
    history.pushState(null, '', '#' + s.toLowerCase())
    window.scrollTo(0, 0)
  }
  const open = (b: Doc, pos?: Position) => {
    write('current:id', b.id)
    choose({ id: b.id, pos, launch: Date.now() })
    go('Reader')
  }
  const session = useRef('')
  const track = useCallback<Track>(
    (seconds, reviews, reviewTime = 0, date = day()) => {
      if (!session.current) session.current = crypto.randomUUID()
      const k = `activity:${date}:${session.current}` as const
      const prior = cloud.cache.current[k]
      write(k, {
        seconds: (prior?.seconds || 0) + seconds,
        reviews: (prior?.reviews || 0) + reviews,
        reviewTime: (prior?.reviewTime || 0) + reviewTime,
      })
    },
    [cloud.cache, write],
  )
  const progress = useMemo(() => statsFor(db), [db])
  function rate(item: Vocab, review = false) {
    const key = normalize(item.text)
    const previous = cloud.cache.current[`word:${key}`]
    const now = Date.now()
    const value =
      review && previous
        ? gradeCard({ ...previous, en: item.en || previous.en }, item.level, now)
        : manualRating(item, previous, now)
    const prior = cloud.cache.current[`xp:${key}`] || (previous ? legacyCredit(previous) : undefined)
    const due = review && previous && previous.due <= now ? previous.due : null
    const { ledger, earned } = award(prior, value.level, due, now)
    write(`word:${key}`, value)
    if (earned || !cloud.cache.current[`xp:${key}`]) write(`xp:${key}`, ledger)
    if (earned) {
      const lvl = levelProgress(progress.total + earned)
      toast(
        '+' +
          earned +
          ' XP · ' +
          (lvl.level > progress.level ? 'Level ' + lvl.level + ' reached!' : levels[value.level]),
      )
    }
    return earned
  }
  const shared = {
    cloud,
    book,
    books,
    words,
    toast,
    go,
    add: () => showImport(true),
    open,
    track,
    progress,
    rate,
  }
  const latest = books.find((b) => b.id === db['current:id'])
  const syncing = status === 'Syncing' || status === 'Saving'
  return (
    <>
      <header className="top">
        <div className="shell topinner">
          <button className="logo" onClick={() => go('Library')} aria-label="Lumi library">
            <Logo />
            Lumi
          </button>
          <nav>
            {nav.map(([name, Icon]) => (
              <button
                className={screen === name ? 'active' : ''}
                aria-current={screen === name ? 'page' : undefined}
                key={name}
                onClick={() => go(name)}
              >
                <Icon />
                {name}
              </button>
            ))}
          </nav>
          <div className="rightTop row">
            <button
              className={'cloud ' + (status === 'Retry sync' ? 'warn' : '')}
              aria-label={status}
              title="Sync with your other devices"
              onClick={cloud.refresh}
            >
              {syncing ? (
                <LoaderCircle className="spin" />
              ) : status === 'Synced' ? (
                <CloudCheck />
              ) : (
                <CloudOff />
              )}
              <span>{status}</span>
            </button>
            <button className="primary import" disabled={!ready} onClick={shared.add}>
              <Plus />
              Import<span> text</span>
            </button>
            <button
              className="avatar"
              onClick={() => showInfo(true)}
              title="Elsie · Account and help"
              aria-label="Account and help"
            >
              ES
            </button>
          </div>
        </div>
      </header>
      <main className="shell">
        {status === 'Retry sync' && (
          <div className="alert" role="alert">
            Your changes haven’t synced yet. Check your connection.{' '}
            <button className="link" onClick={cloud.refresh}>
              Try again
            </button>
          </div>
        )}
        {ready && doc && screen === 'Reader' && latest && book.id !== latest.id && (
          <div className="alert remote">
            You opened “{latest.title}” on another device.{' '}
            <button className="link" onClick={() => open(latest)}>
              Continue here
            </button>
          </div>
        )}
        {!ready || !doc ? (
          <div className="loader">
            <LoaderCircle className="spin" />
            Opening your library…
          </div>
        ) : screen === 'Reader' ? (
          error ? (
            <Empty
              title="Couldn’t load this text"
              action={
                <div className="row">
                  <button onClick={() => go('Library')} className="outline">
                    Library
                  </button>
                  <button className="primary" onClick={retry}>
                    Try again
                  </button>
                </div>
              }
            >
              Check your connection and try again.
            </Empty>
          ) : !body ? (
            <div className="loader">Opening text…</div>
          ) : (
            <Reader key={book.id + doc.launch} {...shared} body={body} start={doc.pos} />
          )
        ) : screen === 'Library' ? (
          <LibraryPage {...shared} />
        ) : screen === 'Vocabulary' ? (
          <Vocabulary {...shared} />
        ) : screen === 'Flashcards' ? (
          <Review {...shared} />
        ) : (
          <Statistics {...shared} />
        )}
      </main>
      {importing && (
        <Importer
          close={() => showImport(false)}
          done={(b, body) => {
            texts[b.id] = body
            write(`book:${b.id}`, b)
            showImport(false)
            open(b)
            toast('Added to your library')
          }}
        />
      )}
      {info && (
        <Dialog title="Your reading space" close={() => showInfo(false)}>
          <div className="account row">
            <span className="avatar">ES</span>
            <div>
              <strong>Elsie</strong>
              <p>
                <Flag /> Romanian to English
              </p>
            </div>
          </div>
          <h3>Reading on another device</h3>
          <p>
            Open this site with the same ChatGPT account. Texts, vocabulary, reading position, bookmarks
            and notes sync online. Wait for “Synced” before switching devices.
          </p>
          <button
            className="outline"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(location.origin)
                toast('Link copied')
                showInfo(false)
              } catch {
                prompt('Copy your private link', location.origin)
              }
            }}
          >
            Copy private link
          </button>
          <h3>Translations</h3>
          <p>
            Lumi checks your saved meanings and a built-in glossary first. Other selections go to
            MyMemory for translation, subject to its daily limit. You can edit any meaning.
          </p>
          <h3>Reading shortcuts</h3>
          <p>
            Click a word or drag across a phrase. On touchscreens, tap a word, choose{' '}
            <strong>Phrase</strong>, then tap the last word. Use keys 1–4 to save a level. Esc closes the
            selection.
          </p>
          <p>
            Blue marks unrated words across your library. Only words rated Known lose their highlight. A
            phrase has its own rating, separate from the words inside it.
          </p>
          <button
            className="link"
            onClick={() => {
              showInfo(false)
              go('Statistics')
            }}
          >
            <Star />
            Level {progress.level} · {xpLabel(progress.total)}
          </button>
        </Dialog>
      )}
      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
    </>
  )
}

function LibraryPage(p: Shared) {
  const [q, set] = useState(''),
    [only, bookmarked] = useState(false),
    [del, confirm] = useState<Doc | null>(null),
    [busy, wait] = useState(false),
    [err, error] = useState('')
  const {
    cloud: { db, write },
    books,
    words,
  } = p
  const known = useMemo(
    () => new Set(words.filter((w) => w.level === 1).map((w) => normalize(w.text))),
    [words],
  )
  const visible = books
    .filter((b) => (!only || db[`mark:${b.id}`]) && normalize(b.title).includes(normalize(q)))
    .sort((a, b) => (db[`pos:${b.id}`]?.when || b.created) - (db[`pos:${a.id}`]?.when || a.created))
  async function remove() {
    if (!del) return
    wait(true)
    error('')
    try {
      await post('books', { remove: del.id })
      delete texts[del.id]
      write(`book:${del.id}`, null)
      if (p.book.id === del.id) {
        write('current:id', 'cluj')
      }
      confirm(null)
      p.toast('Text removed')
    } catch {
      error('Couldn’t remove this text. Please try again.')
    } finally {
      wait(false)
    }
  }
  return (
    <div className="page">
      <Heading title="My library" sub="See how much you already know before you start reading." />
      <div className="filters">
        <SearchBox placeholder="Search texts" value={q} set={set} />
        <button className={'outline ' + (only ? 'picked' : '')} onClick={() => bookmarked(!only)}>
          <Bookmark />
          Bookmarked
        </button>
      </div>
      <div className="library">
        {visible.map((b) => (
          <BookCard key={b.id} b={b} p={p} known={known} del={() => confirm(b)} />
        ))}
      </div>
      {!visible.length && (
        <Empty title={only ? 'No matching bookmarks' : 'No matching texts'}>
          {only
            ? 'Use Bookmark in the reader to mark your place.'
            : 'Try a different title or import a new text.'}
        </Empty>
      )}
      {del && (
        <Dialog title="Remove text?" close={() => confirm(null)}>
          <p>
            “{del.title}” and its notes and bookmark will be deleted from your devices. Saved vocabulary
            stays in your list.
          </p>
          {err && <p className="error">{err}</p>}
          <div className="row end">
            <button className="outline" onClick={() => confirm(null)}>
              Cancel
            </button>
            <button className="primary danger" disabled={busy} onClick={remove}>
              Remove
            </button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
function BookCard({ b, p, known, del }: { b: Doc; p: Shared; known: Set<string>; del: () => void }) {
  const { body, error, retry } = useText(b.id)
  const f = useMemo(() => counts(body), [body]),
    c = coverage(f, known),
    mark = p.cloud.db[`mark:${b.id}`],
    pos = p.cloud.db[`pos:${b.id}`]
  const Icon = b.kind === 'Website' ? Globe2 : b.kind === 'PDF' ? FileText : Book
  return (
    <article className="bookpanel panel">
      <button className="bookmain" onClick={() => p.open(b)}>
        {b.id === 'cluj' ? (
          <img src="/cluj.webp" alt="" />
        ) : (
          <span className={'bookart ' + b.kind}>
            <Icon size={56} />
          </span>
        )}
        <div>
          <small>
            {b.kind} {body && ' · ' + c.total.toLocaleString('en-GB') + ' words'}
          </small>
          <h2>{b.title}</h2>
          <div className="row spread">
            <strong>{body ? c.percent + '% known' : error ? 'Unavailable' : 'Counting…'}</strong>
            <small>
              {body && c.n.toLocaleString('en-GB') + ' of ' + c.total.toLocaleString('en-GB')}
            </small>
          </div>
          <div className="progress">
            <i style={{ width: c.percent + '%' }} />
          </div>
        </div>
      </button>
      <div className="row bookactions">
        <button className="link" onClick={() => (error ? retry() : p.open(b))}>
          <BookOpen />
          {error ? 'Retry' : pos ? 'Continue' : 'Read'}
        </button>
        {mark && (
          <button className="link" title={mark.label} onClick={() => p.open(b, mark)}>
            <Bookmark fill="currentColor" />
            Bookmark
          </button>
        )}
        {b.id !== 'cluj' && (
          <button className="icon" onClick={del} title="Remove text" aria-label="Remove text">
            <Trash2 />
          </button>
        )}
      </div>
    </article>
  )
}
function Heading({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="heading">
      <h1>{title}</h1>
      <p>{sub}</p>
    </div>
  )
}
function Dropdown({
  value,
  options,
  set,
  label,
}: {
  value: string
  options: string[]
  set: (s: string) => void
  label: string
}) {
  return (
    <label className="dropdown">
      <select value={value} aria-label={label} onChange={(e) => set(e.target.value)}>
        {options.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
      <ChevronDown />
    </label>
  )
}
function Vocabulary(p: Shared) {
  const [level, setLevel] = useState(0),
    [sort, order] = useState('Learning first'),
    [q, set] = useState(''),
    [type, filter] = useState('All types'),
    [edit, select] = useState<Vocab | null>(null)
  const {
    words,
    cloud: { write },
    go,
  } = p
  const rows = words
    .filter(
      (w) =>
        (!level || level === w.level) &&
        (type === 'All types' || (type === 'Words') === !normalize(w.text).includes(' ')) &&
        normalize(w.text + ' ' + w.en).includes(normalize(q)),
    )
    .sort(
      (a, b) =>
        (sort === 'Learning first'
          ? b.level - a.level
          : sort === 'Known first'
            ? a.level - b.level
            : sort === 'A–Z'
              ? a.text.localeCompare(b.text, 'ro')
              : 0) || b.created - a.created,
    )
  function save(w: Vocab) {
    p.rate(w)
    select(null)
  }
  return (
    <div className="page">
      <Heading title="Vocabulary" sub="Your saved words, phrases and sentences across all texts." />
      <div className="chips">
        {[0, ...nums].map((n) => (
          <button
            key={n}
            className={'chip l' + n + (level === n ? ' selected' : '')}
            onClick={() => setLevel(n)}
          >
            {!!n && <i className="leveldot" />}
            {n ? levels[n] : 'All'} <small>{words.filter((w) => !n || w.level === n).length}</small>
          </button>
        ))}
      </div>
      <div className="filters">
        <SearchBox value={q} set={set} placeholder="Search Romanian or English" />
        <Dropdown
          value={type}
          set={filter}
          options={['All types', 'Words', 'Phrases & sentences']}
          label="Type"
        />
        <Dropdown
          value={sort}
          set={order}
          options={['Learning first', 'Known first', 'Newest first', 'A–Z']}
          label="Sort by familiarity or date"
        />
      </div>
      {!!rows.length ? (
        <div className="table panel">
          <div className="vrow thead">
            <b>Romanian</b>
            <b>English</b>
            <b>Familiarity</b>
            <span />
          </div>
          {rows.map((w) => (
            <div className="vrow" key={normalize(w.text)}>
              <button className="term" onClick={() => select(w)}>
                {w.text}
              </button>
              <span>{w.en || 'Add translation'}</span>
              <label className={'selectlevel l' + w.level}>
                <i className="leveldot" />
                <select
                  aria-label={'Level of ' + w.text}
                  value={w.level}
                  onChange={(e) => save({ ...w, level: +e.target.value, due: 0, interval: 0 })}
                >
                  {nums.map((n) => (
                    <option value={n} key={n}>
                      {levels[n]}
                    </option>
                  ))}
                </select>
                <ChevronDown />
              </label>
              <button className="icon" aria-label={'Edit ' + w.text} onClick={() => select(w)}>
                <Pencil />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <Empty
          title={words.length ? 'No matches' : 'Save your first word'}
          action={
            <button className="primary" onClick={() => go('Reader')}>
              Open reader
            </button>
          }
        >
          {words.length
            ? 'Try changing your search or filters.'
            : 'Select a word or phrase in the reader and give it a level from 1 to 4.'}
        </Empty>
      )}
      {edit && (
        <Dialog title="Edit vocabulary" close={() => select(null)}>
          <div className="row">
            <h3 className="wrap">{edit.text}</h3>
            <button className="icon" aria-label="Listen" onClick={() => speak(edit.text)}>
              <Volume2 />
            </button>
          </div>
          <label className="field">
            English
            <input
              autoFocus
              value={edit.en}
              maxLength={4000}
              onChange={(e) => select({ ...edit, en: e.target.value })}
            />
          </label>
          {!edit.en && (
            <button
              className="link"
              onClick={() => {
                const w = edit
                translate(w.text)
                  .then((en) => select((prev) => (prev === w ? { ...prev, en } : prev)))
                  .catch(() => p.toast('Please enter a meaning manually.'))
              }}
            >
              Look up translation
            </button>
          )}
          <p lang="ro">{edit.context}</p>
          <LevelButtons
            active={edit.level}
            change={(level) => select({ ...edit, level, due: 0, interval: 0 })}
          />
          <div className="row spread">
            <button
              className="link error"
              onClick={() => {
                if (window.confirm('Remove this entry from vocabulary and flashcards?')) {
                  const id = normalize(edit.text)
                  const old = p.cloud.cache.current[`word:${id}`]
                  if (old && !p.cloud.cache.current[`xp:${id}`]) write(`xp:${id}`, legacyCredit(old))
                  write(`word:${id}`, null)
                  select(null)
                }
              }}
            >
              <Trash2 />
              Remove
            </button>
            <button className="primary" onClick={() => save(edit)}>
              Save changes
            </button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
function Review(p: Shared) {
  const [group, filter] = useState('All levels'),
    [session, start] = useState<string[] | null>(null),
    [reveal, flip] = useState(false),
    [done, count] = useState(0),
    [lookup, answer] = useState(''),
    [earned, earn] = useState(0),
    [now, tick] = useState(Date.now)
  const [dueOnly, limit] = useState(true)
  useStudyClock(p.track, !!session?.length, true)
  useEffect(() => {
    const update = () => tick(Date.now())
    const timer = setInterval(update, 10000)
    window.addEventListener('focus', update)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', update)
    }
  }, [])
  const available = p.words
    .filter((w) => group === 'All levels' || (group === 'Still studying' ? w.level > 1 : w.level === 4))
    .sort((a, b) => a.due - b.due || a.created - b.created)
  const due = available.filter((w) => w.due <= now)
  const upcoming = available.filter((w) => w.due > now)
  const current = session?.length ? p.cloud.db[`word:${session[0]}`] : null
  const begin = (deck: Vocab[], scheduled = true) => {
    limit(scheduled)
    earn(0)
    tick(Date.now())
    start(deck.map((w) => normalize(w.text)))
    count(0)
    flip(false)
    answer('')
  }
  const next = () => {
    start((old) => old?.slice(1) || [])
    count((n) => n + 1)
    flip(false)
    answer('')
  }
  function grade(n: number) {
    if (!current || !reveal) return
    const received = p.rate({ ...current, en: current.en || lookup, level: n }, true)
    earn((old) => old + received)
    tick(Date.now())
    p.track(0, 1)
    next()
  }
  useHotkeys(grade, () => start(null))
  useEffect(() => {
    if (session?.length && (!current || (dueOnly && current.due > Date.now()))) {
      start((old) => old?.slice(1) || [])
      flip(false)
      answer('')
    }
  }, [session, current, dueOnly])
  useEffect(() => {
    let on = true
    if (current && reveal && !current.en)
      translate(current.text)
        .then((en) => {
          if (on) answer(en)
        })
        .catch(() => {})
    return () => {
      on = false
    }
  }, [current, reveal])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        current &&
        !reveal &&
        e.code === 'Space' &&
        !e.repeat &&
        !document.querySelector('dialog[open]') &&
        !(e.target as HTMLElement)?.closest('button,input,textarea')
      ) {
        e.preventDefault()
        flip(true)
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [current, reveal])
  return (
    <div className="page narrow">
      <Heading title="Flashcards" sub="Spaced repetition brings each card back when it’s due." />
      {session === null ? (
        <>
          <div className="chips">
            {['All levels', 'Still studying', 'Learning'].map((s) => (
              <button
                key={s}
                onClick={() => filter(s)}
                className={'chip ' + (group === s ? 'selected' : '')}
              >
                {s}
              </button>
            ))}
          </div>
          {available.length ? (
            <div className="panel reviewHome">
              <div className="reviewHead">
                <div className="deckSymbol">
                  <Layers3 />
                </div>
                <div>
                  <h2>{due.length ? due.length + ' due for review' : 'All caught up'}</h2>
                  <p>
                    {available.length} {available.length === 1 ? 'card' : 'cards'} ·{' '}
                    {group === 'All levels'
                      ? 'Levels 1–4'
                      : group === 'Learning'
                        ? 'Level 4'
                        : 'Levels 2–4'}
                  </p>
                </div>
                {!!due.length && (
                  <button className="primary" onClick={() => begin(due)}>
                    Start review
                  </button>
                )}
              </div>
              {!!upcoming.length && (
                <div className="dueList">
                  <h3>
                    <CalendarClock />
                    Upcoming reviews
                  </h3>
                  {upcoming.slice(0, 4).map((w) => (
                    <div key={normalize(w.text)} className={'row l' + w.level}>
                      <i className="leveldot" />
                      <span lang="ro">{w.text}</span>
                      <time title={new Date(w.due).toLocaleString('en-GB')}>{dueText(w.due, now)}</time>
                    </div>
                  ))}
                  {upcoming.length > 4 && <small>+ {upcoming.length - 4} more scheduled</small>}
                </div>
              )}
              <div className="practice">
                <button className="outline" onClick={() => begin(available, false)}>
                  Practise all {available.length}
                </button>
                <small>Early practice keeps the next review date if your rating stays the same.</small>
              </div>
              <details className="xpHelp">
                <summary>
                  How spaced repetition works <ChevronDown />
                </summary>
                <p>
                  New learning cards are ready now. After a scheduled review, Learning repeats in 10
                  minutes. Familiar, Confident and Known start at 1, 3 and 7 days. Successful reviews
                  stretch the gap. A lower rating brings a card back sooner.
                </p>
                <p>
                  Scheduled reviews earn XP. During early practice you can earn XP for a new personal
                  best.
                </p>
              </details>
            </div>
          ) : (
            <Empty
              title="No cards in this deck"
              action={
                <button className="primary" onClick={() => p.go('Reader')}>
                  Open reader
                </button>
              }
            >
              Save a word as Learning with key 4 or choose another deck.
            </Empty>
          )}
        </>
      ) : current ? (
        <>
          <div className="spread row">
            <strong>
              Card {done + 1} of {session.length + done}
            </strong>
            <button className="link" onClick={() => start(null)}>
              End review
            </button>
          </div>
          <div className="progress">
            <i style={{ width: (100 * done) / (session.length + done) + '%' }} />
          </div>
          <div className="panel deck">
            <Flag />
            <h2 lang="ro">{current.text}</h2>
            <button className="icon" aria-label="Listen in Romanian" onClick={() => speak(current.text)}>
              <Volume2 />
            </button>
            {current.context !== current.text && <p lang="ro">{current.context}</p>}
            {!reveal ? (
              <button className="primary" onClick={() => flip(true)}>
                Show answer
              </button>
            ) : (
              <>
                <h3>{current.en || lookup || 'No saved meaning'}</h3>
                {!current.en && !lookup && (
                  <button
                    className="link"
                    onClick={() => {
                      const val = prompt('English meaning')
                      if (val) answer(val)
                    }}
                  >
                    Add your translation
                  </button>
                )}
                <p>How well did you know it?</p>
                <div className="reviewGrading">
                  <small>Next review</small>
                  <LevelButtons
                    dueCard={current}
                    change={grade}
                    betterThan={
                      current.due <= now
                        ? 5
                        : (p.cloud.db[`xp:${normalize(current.text)}`]?.best ?? current.level)
                    }
                  />
                </div>
              </>
            )}
          </div>
        </>
      ) : (
        <Empty
          title="Review complete"
          action={
            <button className="primary" onClick={() => start(null)}>
              Back to decks
            </button>
          }
        >
          You reviewed {done} {done === 1 ? 'card' : 'cards'} and earned {xpLabel(earned)}.
          {upcoming.length > 0 && (
            <span className="nextDue">Next review · {dueText(upcoming[0].due, now)}</span>
          )}
        </Empty>
      )}
    </div>
  )
}
function Statistics({ progress, words, books }: Shared) {
  const { days } = progress
  let streak = 0
  const offset = days.has(day()) ? 0 : 1
  while (days.has(day(dayBefore(streak + offset)))) streak++
  const total = [...days.values()].reduce((a, v) => a + v.seconds, 0),
    reviews = [...days.values()].reduce((a, v) => a + v.reviews, 0)
  const wc = words.filter((w) => !normalize(w.text).includes(' ')).length,
    pc = words.length - wc
  const week = Array.from({ length: 7 }, (_, i) => dayBefore(6 - i))
  const peak = Math.max(60, ...week.map((d) => days.get(day(d))?.seconds || 0))
  const time = duration
  const stats = [
    [BookMarked, words.length, 'Saved entries'],
    [Clock3, time(total), 'Active reading'],
    [Layers, reviews, 'Cards reviewed'],
    [ChartNoAxesColumn, streak, 'Day streak'],
  ] as const
  return (
    <div className="page">
      <Heading title="Statistics" sub="Your reading and review activity across devices." />
      <Experience progress={progress} />
      <ActivityGrid days={days} />
      <div className="metrics">
        {stats.map(([Icon, n, title]) => (
          <div key={title} className="panel metric">
            <Icon />
            <strong>{n}</strong>
            <span>{title}</span>
          </div>
        ))}
      </div>
      <div className="statgrid">
        <div className="panel stat">
          <h2>Reading time</h2>
          <p>Last 7 days</p>
          <div className="bars">
            {week.map((d) => {
              const t = days.get(day(d))?.seconds || 0
              return (
                <div key={day(d)}>
                  <small>{time(t)}</small>
                  <span style={{ height: Math.max(3, (140 * t) / peak) }} />
                  <small>{d.toLocaleDateString('en-GB', { weekday: 'short' })}</small>
                </div>
              )
            })}
          </div>
        </div>
        <div className="panel stat">
          <h2>Familiarity</h2>
          <p>
            {wc} {wc === 1 ? 'word' : 'words'} · {pc}{' '}
            {pc === 1 ? 'phrase or sentence' : 'phrases and sentences'}
          </p>
          {nums.map((n) => {
            const count = words.filter((w) => w.level === n).length
            return (
              <div className={'statlevel l' + n} key={n}>
                <div className="row">
                  <i className="leveldot" />
                  {levels[n]}
                  <b>{count}</b>
                </div>
                <div className="progress">
                  <i style={{ width: (count * 100) / Math.max(1, words.length) + '%' }} />
                </div>
              </div>
            )
          })}
        </div>
      </div>
      <small>
        {books.length} {books.length === 1 ? 'text' : 'texts'} in your library. Reading and review timers
        pause after two minutes without interaction or when you leave the tab.
      </small>
    </div>
  )
}

'use client'
import { WordInfo } from './word-info'
import { useEncounters } from './encounters'
import { TranslationTest } from './translation-test'
import { stopAudio } from './pronunciation'
import { AudioPrompt } from './audio-prompt'
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState, useCallback } from 'react'
import {
  Maximize2,
  Minimize2,
  ListTree,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Eye,
  EyeOff,
  Star,
  Languages,
  LoaderCircle,
  NotebookPen,
  Pencil,
  TextSelect,
  TextQuote,
  X,
  Lightbulb,
  Trash2,
  Undo2,
  ChevronDown,
  Type,
  BookOpen,
} from 'lucide-react'
import { Parallel, BilingualToggle } from './parallel'
import { coverSrc } from './book-details'
import { normalize } from './story'
import { useStudyClock } from './study-clock'
import { xpLabel, wordLevel } from './progress'
import {
  type Selection,
  type Word,
  type Position,
  type Vocab,
  parsePage,
  counts,
  eligibleCount,
  splitPages,
  bookmarkPercent,
  regex,
  cached,
  translate,
  levels,
} from './model'
import { type Shared, Flag, LevelButtons, useHotkeys, IgnoreButton } from './noxi'
type Props = Shared & { body: string; start?: Position }
function jump(at: number) {
  requestAnimationFrame(() => {
    const el = document.querySelector<HTMLElement>('[data-at="' + at + '"]')
    if (el) el.scrollIntoView({ block: 'center', behavior: 'instant' })
  })
}
function resolveRanges(words: Word[], entries: Vocab[]) {
  const seen = new Map<number, number>()
  const groups = new Map<string, { phrase: string[]; level: number }[]>()
  for (const entry of entries) {
    if (!entry.text.includes(' ')) continue
    const phrase = Array.from(entry.text.matchAll(regex), (m) => normalize(m[0]))
    if (phrase.length < 2) continue
    if (!groups.has(phrase[0])) groups.set(phrase[0], [])
    groups.get(phrase[0])!.push({ phrase, level: entry.level })
  }
  words.forEach((w, i) => {
    for (const { phrase, level } of groups.get(w.key) || []) {
      if (phrase.every((key, j) => words[i + j]?.key === key))
        phrase.forEach((_, j) => seen.set(words[i + j].start, level))
    }
  })
  return seen
}
export default function Reader(p: Props) {
  const {
    cloud: { db, write, cache },
    book,
    body,
    words,
    go,
    toast,
    track,
  } = p
  const id = book.id,
    starter = id === 'cluj',
    initial = useRef(p.start || db[`pos:${id}`])
  const { pages, starts, chapters } = useMemo(() => {
    const starts: number[] = []
    const pages = splitPages(body, starts, book.chapters)
    const pageAt = new Map(starts.map((offset, i) => [offset, i]))
    const chapters = (book.chapters || []).map((c) => ({ ...c, page: pageAt.get(c.at) ?? 0 }))
    return { pages, starts, chapters }
  }, [body, book.chapters])
  const [page, setPage] = useState(Math.min(initial.current?.page || 0, pages.length - 1))
  const current = pages[page] || ''
  const chapter = chapters.findLast((c) => c.page <= page)
  const [focus, setFocus] = useState(false)
  const focusAnchor = useRef<{ at: number; top: number } | null>(null)
  const enterButton = useRef<HTMLButtonElement>(null)
  const exitButton = useRef<HTMLButtonElement>(null)
  const { lines, words: tokens, pick } = useMemo(() => parsePage(current), [current])
  const frequencies = useMemo(() => counts(body), [body])
  const total = eligibleCount(frequencies, p.ignored)
  const [sel, select] = useState<Selection | null>(() =>
    starter && !initial.current ? pick(tokens[3].start) : null,
  )
  const [range, begin] = useState<number | null>(null)
  const [panel, pop] = useState(false),
    [notes, note] = useState(false),
    [display, menu] = useState(false),
    [bookmarks, marks] = useState(false)
  const [size, font] = useState(21),
    [serif, face] = useState(true),
    [colors, toggle] = useState(true)
  const [hidden, hide] = useState(false),
    [shown, reveal] = useState(false)
  const [bilingual, dual] = useState(false)
  const [mode, edit] = useState(false),
    [input, meaning] = useState('')
  const [answer, setAnswer] = useState({ key: '', text: '', error: false })
  const [retry, again] = useState(0)
  const [drag, dragging] = useState<{ a: number; b: number } | null>(null)
  const lastPosition = useRef(initial.current?.when || 0)
  const [spot, point] = useState<number | null>(initial.current?.at ?? null)
  const touch = useRef(false)
  const dragRef = useRef<{ a: number; b: number } | null>(null)
  const key = normalize(sel?.q || ''),
    ignored = p.ignored.has(key),
    saved = ignored ? undefined : db[`word:${key}`]
  const label =
    saved?.en ||
    cached(sel?.q || '') ||
    (/^\p{N}+[\p{N}.,]*$/u.test(key) ? key : answer.key === key ? answer.text : '')
  const failed = answer.key === key && answer.error && !label
  const mark = db[`mark:${id}`]
  const markedPercent = useMemo(
    () => (mark ? bookmarkPercent(pages, mark, frequencies.total) : ''),
    [pages, mark, frequencies.total],
  )
  const canSee = !focus && (!hidden || shown)
  const side = useRef<HTMLDivElement>(null)
  const textArea = useRef<HTMLTextAreaElement>(null)
  const tools = useRef<HTMLDivElement>(null)
  const ranges = useMemo(() => resolveRanges(tokens, words), [tokens, words])
  const first = tokens.find((x) => sel && x.start >= sel.start)
  const last = tokens.findLast((x) => sel && x.end <= sel.end)
  const whole = first && last ? pick(first.start, last.start, true) : null
  const [position, setPosition] = useState(page + 1)
  const [small, mobile] = useState(false)
  const encounter = useEncounters(
    p.cloud,
    page,
    tokens,
    focus ? 'focus' : bilingual ? 'parallel' : 'reader',
    !focus && small && panel,
  )
  useEffect(() => {
    const media = window.matchMedia('(max-width: 860px)')
    const change = () => mobile(media.matches)
    change()
    media.addEventListener('change', change)
    try {
      const pref = JSON.parse(localStorage.getItem('lumi-display') || '{}')
      if (pref.size) font(pref.size)
      if (pref.serif === false) face(false)
      if (pref.highlightVersion === 2 && pref.colors === false) toggle(false)
    } catch {}
    return () => media.removeEventListener('change', change)
  }, [])
  function preferences(s: number, f: boolean, c: boolean) {
    font(s)
    face(f)
    toggle(c)
    try {
      localStorage.setItem(
        'lumi-display',
        JSON.stringify({ size: s, serif: f, colors: c, highlightVersion: 2 }),
      )
    } catch {}
  }
  const place = useCallback(
    (at: number) => {
      const atWord = tokens.find((w) => w.start === at) || tokens[0]
      return {
        at: atWord?.start || 0,
        when: Date.now(),
        label: current.slice(atWord?.start || 0, (atWord?.start || 0) + 65).trim(),
        page,
      }
    },
    [page, current, tokens],
  )
  const remember = useCallback(
    (at: number) => {
      const pos = place(at)
      lastPosition.current = pos.when
      write(`pos:${id}`, pos)
      if (cache.current['current:id'] !== id) write('current:id', id)
    },
    [write, id, place, cache],
  )
  const visibleWord = useCallback(() => {
    const elements = document.querySelectorAll<HTMLElement>('[data-at]')
    for (const el of elements) {
      const rect = el.getBoundingClientRect()
      if (rect.bottom > Math.min(window.innerHeight * 0.24, 165)) return Number(el.dataset.at)
    }
    return tokens.at(-1)?.start || 0
  }, [tokens])
  function switchFocus() {
    const at = visibleWord()
    const anchor = document.querySelector<HTMLElement>('[data-at="' + at + '"]')
    const top = anchor?.getBoundingClientRect().top || 0
    focusAnchor.current = { at, top }
    stopAudio()
    menu(false)
    marks(false)
    begin(null)
    setFocus(!focus)
  }
  useLayoutEffect(() => {
    const before = focusAnchor.current
    if (!before) return
    focusAnchor.current = null
    const anchor = document.querySelector<HTMLElement>('[data-at="' + before.at + '"]')
    if (anchor) {
      // The cover and side panel change the line breaks and height above the text.
      const y = Math.max(focus ? 72 : 105, Math.min(before.top, window.innerHeight * 0.3))
      if (before.at === tokens[0]?.start && window.scrollY < 10) window.scrollTo(0, 0)
      else window.scrollBy(0, anchor.getBoundingClientRect().top - y)
    }
    const target = focus ? exitButton : enterButton
    target.current?.focus({ preventScroll: true })
  }, [focus, tokens])
  useEffect(() => {
    if (!initial.current) return
    const { at } = initial.current
    if (at > 0 || p.start) jump(at)
    if (p.start) remember(at)
    initial.current = undefined
  }, [])
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    let user = false
    const start = () => {
      user = true
    }
    const keyScroll = (e: KeyboardEvent) => {
      if (
        ['Space', 'PageDown', 'PageUp', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.code) &&
        !(e.target as HTMLElement)?.closest('textarea,input,button,select')
      )
        start()
    }
    window.addEventListener('keydown', keyScroll)
    const move = () => {
      if (!user) return
      clearTimeout(timer)
      timer = setTimeout(() => {
        remember(visibleWord())
        user = false
      }, 450)
    }
    window.addEventListener('wheel', start)
    window.addEventListener('touchmove', start)
    window.addEventListener('scroll', move)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('keydown', keyScroll)
      window.removeEventListener('wheel', start)
      window.removeEventListener('touchmove', start)
      window.removeEventListener('scroll', move)
    }
  }, [remember, visibleWord])
  useStudyClock(track, true)
  useEffect(() => {
    const check = (e: PointerEvent) => {
      if (!tools.current?.contains(e.target as Node)) {
        marks(false)
        menu(false)
      }
    }
    document.addEventListener('pointerdown', check)
    return () => document.removeEventListener('pointerdown', check)
  }, [])
  function choose(selection: Selection | null) {
    if (!selection) return
    if (selection.q.length > 3200) {
      toast('Choose up to 3,200 characters at a time.')
      return
    }
    encounter(selection.start, selection.end)
    select(selection)
    begin(null)
    edit(false)
    pop(true)
    reveal(false)
    point(null)
    const token = tokens.find((t) => t.start >= selection.start)
    if (token) remember(token.start)
    if (side.current) {
      side.current.scrollTop = 0
      const panel = side.current.querySelector('.translation')
      if (panel) panel.scrollTop = 0
    }
    if (small && side.current) {
      requestAnimationFrame(() => {
        const el = document.querySelector<HTMLElement>('.word.chosen')
        if (!el || !side.current) return
        const rect = el.getBoundingClientRect(),
          until = side.current.getBoundingClientRect().top
        if (rect.bottom > until - 12 || rect.top < 84)
          window.scrollBy(0, rect.top - Math.max(88, until * 0.52))
      })
    }
  }
  const act = useRef(choose)
  act.current = choose
  useEffect(() => {
    function end() {
      const v = dragRef.current
      if (v) {
        dragRef.current = null
        dragging(null)
        act.current(pick(v.a, v.b))
      }
    }
    function cancel() {
      dragRef.current = null
      dragging(null)
    }
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('blur', cancel)
    return () => {
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('blur', cancel)
    }
  }, [pick])
  useEffect(() => {
    if (!sel || ignored || !canSee || label || (!panel && small)) return
    let active = true
    setAnswer({ key, text: '', error: false })
    translate(sel.q)
      .then((en) => {
        if (active) setAnswer({ key, text: en, error: false })
      })
      .catch(() => {
        if (active) setAnswer({ key, text: '', error: true })
      })
    return () => {
      active = false
    }
  }, [sel, key, canSee, panel, small, retry, label, ignored])
  function clear() {
    if (bookmarks || display) {
      marks(false)
      menu(false)
      return
    }
    if (mode) {
      edit(false)
      return
    }
    if (range !== null) {
      begin(null)
      pop(true)
      return
    }
    select(null)
    pop(false)
    point(null)
  }
  function saveLevel(n: number, en = label) {
    if (!sel || !key || cache.current[`ignored:${key}`]) return
    const k = `word:${key}` as const
    const now = Date.now(),
      prev = cache.current[k]
    const value: Vocab = {
      text: sel.q,
      en: en.trim(),
      level: n,
      context: sel.context,
      book: id,
      created: prev?.created || now,
      updated: now,
      due: 0,
      interval: 0,
      reviews: prev?.reviews || 0,
    }
    p.rate(value)
    if (!value.en && canSee)
      translate(sel.q)
        .then((result) => {
          const v = cache.current[k]
          if (v && !v.en && !cache.current[`ignored:${key}`]) write(k, { ...v, en: result })
        })
        .catch(() => toast('Level saved. Add an English meaning in Vocabulary.'))
    if (small) {
      pop(false)
      select(null)
    }
  }
  useHotkeys(
    (n) => {
      if (sel && canSee && !mode && range === null && (!small || panel)) saveLevel(n)
    },
    focus ? switchFocus : clear,
  )
  useEffect(() => {
    if (!focus) return
    const turn = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.repeat) return
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        jumpPage(page + (e.key === 'ArrowRight' ? 1 : -1))
      }
    }
    window.addEventListener('keydown', turn)
    return () => window.removeEventListener('keydown', turn)
  }, [focus, page, pages])
  function jumpPage(to: number, where?: Position) {
    if (to < 0 || to >= pages.length) return
    stopAudio()
    setPage(to)
    edit(false)
    setPosition(to + 1)
    select(null)
    pop(false)
    begin(null)
    marks(false)
    point(where?.at ?? null)
    lastPosition.current = Date.now()
    write(`pos:${id}`, {
      at: where?.at || 0,
      page: to,
      label: where?.label || pages[to].slice(0, 65),
      when: lastPosition.current,
    })
    write('current:id', id)
    if (where) jump(where.at)
    else window.scrollTo(0, 0)
  }
  function saveMark() {
    const el = first
      ? document
          .querySelector<HTMLElement>('[data-at="' + first.start + '"]')
          ?.getBoundingClientRect()
      : null
    const top = tools.current?.closest('.toolbar')?.getBoundingClientRect().bottom || 60
    const at =
      first && el && el.top >= top && el.bottom < window.innerHeight ? first.start : visibleWord()
    const saved = place(at)
    write(`mark:${id}`, saved)
    marks(false)
    toast('Bookmark saved · ' + bookmarkPercent(pages, saved, frequencies.total) + ' through')
  }
  function notepad() {
    if (!notes || (small && !panel)) {
      note(true)
      hide(true)
      reveal(false)
      if (small) pop(true)
      setTimeout(() => {
        textArea.current?.focus({ preventScroll: true })
        if (small) textArea.current?.scrollIntoView({ block: 'nearest' })
      }, 50)
    } else {
      note(false)
      hide(false)
      if (!sel) pop(false)
    }
  }
  function renderWord(t: Word, linked = false, context = false) {
    if (focus)
      return (
        <span key={t.start} data-at={t.start}>
          {t.raw}
        </span>
      )
    const level = wordLevel(db, t.key)
    const phrase = ranges.get(t.start)
    const selected =
      small && !panel && range === null
        ? false
        : drag
          ? t.start >= Math.min(drag.a, drag.b) && t.start <= Math.max(drag.a, drag.b)
          : sel && t.start >= sel.start && t.end <= sel.end
    const marked = mark?.at === t.start && mark.page === page
    return (
      <span
        key={t.start}
        role="button"
        tabIndex={0}
        data-at={t.start}
        aria-description={level === null ? 'Ignored' : level === 0 ? 'New word' : levels[level]}
        className={
          (level === null ? 'word ignored' : 'word l' + (colors ? level : 1)) +
          (colors && level !== null && level !== 1 && phrase && phrase > 1
            ? ' phraseLine phrase' + phrase
            : '') +
          (selected ? (saved && !drag ? ' chosen rated' : ' chosen') : '') +
          (linked ? (context ? ' linkedContext' : ' linkedRomanian') : '') +
          (marked ? ' marked' : '') +
          (spot === t.start ? ' spot' : '')
        }
        onPointerDown={(e) => {
          touch.current = e.pointerType !== 'mouse'
          if (touch.current || e.button !== 0) return
          e.preventDefault()
          ;(document.activeElement as HTMLElement)?.blur()
          dragRef.current = { a: range ?? t.start, b: t.start }
          dragging(dragRef.current)
        }}
        onPointerEnter={() => {
          if (dragRef.current) {
            dragRef.current = { ...dragRef.current, b: t.start }
            dragging(dragRef.current)
          }
        }}
        onClick={(e) => {
          if (
            e.detail === 0 ||
            ['touch', 'pen'].includes((e.nativeEvent as PointerEvent).pointerType) ||
            touch.current
          )
            choose(pick(range ?? t.start, t.start))
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            choose(pick(range ?? t.start, t.start))
          }
        }}
      >
        {t.raw}
      </span>
    )
  }
  function renderLine(line: (typeof lines)[number], starts?: number[], context?: boolean) {
    const parts: React.ReactNode[] = []
    let cursor = line.start
    for (const t of line.words) {
      parts.push(current.slice(cursor, t.start), renderWord(t, starts?.includes(t.start), context))
      cursor = t.end
    }
    parts.push(current.slice(cursor, line.end))
    return parts
  }
  const remote = db[`pos:${id}`]
  return (
    <>
      {remote && remote.when > lastPosition.current && (
        <div className="alert remote">
          Your place changed on another device.{' '}
          <button className="link" onClick={() => jumpPage(remote.page, remote)}>
            Go to page {remote.page + 1}
          </button>
        </div>
      )}
      <div className="toolbar row spread">
        <div className="row readingProgress">
          <button className="back" onClick={() => go('Library')}>
            <ChevronLeft />
            <span>Back to </span>library
          </button>
          <button
            className="xpLink"
            onClick={() => go('Statistics')}
            aria-label={
              'Level ' + p.progress.level + ', ' + xpLabel(p.progress.total) + '. Open statistics'
            }
            title={xpLabel(p.progress.remaining) + ' to level ' + (p.progress.level + 1)}
          >
            <Star /> <span>Lv. {p.progress.level}</span>
            <b>{xpLabel(p.progress.total)}</b>
          </button>
        </div>
        <div className="row tools" ref={tools}>
          <button
            ref={enterButton}
            className="tool focusTool"
            onClick={switchFocus}
            aria-label="Focus mode"
            title="Focus mode"
          >
            <Maximize2 />
            <span>Focus</span>
          </button>
          <div className="relative">
            <button
              aria-label="Reading settings"
              className={'tool type ' + (display ? 'picked' : '')}
              onClick={() => {
                menu(!display)
                marks(false)
              }}
            >
              Aa <ChevronDown size={15} />
            </button>
            {display && (
              <div className="popover settings panel">
                <h3>Reading settings</h3>
                <div className="row spread">
                  Text size{' '}
                  <div className="row">
                    <button
                      className="outline"
                      aria-label="Smaller text"
                      disabled={size <= 16}
                      onClick={() => preferences(size - 1, serif, colors)}
                    >
                      −
                    </button>
                    {size}
                    <button
                      className="outline"
                      aria-label="Larger text"
                      disabled={size >= 32}
                      onClick={() => preferences(size + 1, serif, colors)}
                    >
                      +
                    </button>
                  </div>
                </div>
                <div className="tabs">
                  <button
                    className={serif ? 'active' : ''}
                    onClick={() => preferences(size, true, colors)}
                  >
                    Serif
                  </button>
                  <button
                    className={!serif ? 'active' : ''}
                    onClick={() => preferences(size, false, colors)}
                  >
                    Sans serif
                  </button>
                </div>
                <label className="row spread">
                  Highlights
                  <input
                    type="checkbox"
                    checked={colors}
                    onChange={() => preferences(size, serif, !colors)}
                  />
                </label>
                <small className="newLegend">
                  <i />
                  Blue marks unrated words. Press 1 to mark a word as known, or use Ignore word to
                  skip names and numbers.
                </small>
              </div>
            )}
          </div>
          <div className="relative">
            <button
              aria-label={mark ? 'Bookmark options' : 'Save bookmark'}
              className={'tool bookmarkTool ' + (mark ? 'picked' : '')}
              title={mark ? 'Bookmarked at ' + markedPercent : 'Save bookmark'}
              onClick={() => {
                menu(false)
                if (mark) marks(!bookmarks)
                else saveMark()
              }}
            >
              <Bookmark fill={mark ? 'currentColor' : 'none'} />
              <span>{mark ? 'Bookmarked' : 'Bookmark'}</span>
              {mark && <b>{markedPercent}</b>}
            </button>
            {bookmarks && mark && (
              <div className="popover markmenu panel">
                <strong>
                  {markedPercent} through · Page {mark.page + 1} of {pages.length}
                </strong>
                <small>{mark.label}…</small>
                <button onClick={() => jumpPage(mark.page, mark)}>
                  <Bookmark />
                  Go to bookmark
                </button>
                <button onClick={saveMark}>
                  <Check />
                  Move bookmark here
                </button>
                <button
                  onClick={() => {
                    write(`mark:${id}`, null)
                    marks(false)
                  }}
                >
                  <Trash2 />
                  Remove bookmark
                </button>
              </div>
            )}
          </div>
          <button
            aria-pressed={notes}
            aria-label="Notepad"
            className={'tool ' + (notes ? 'picked' : '')}
            onClick={notepad}
          >
            <NotebookPen />
            <span>Notepad</span>
          </button>
        </div>
      </div>
      <div className={'readergrid' + (focus ? ' focusReader' : '')}>
        {focus && (
          <div className="exitStrip">
            <button
              ref={exitButton}
              className="tool exitFocus"
              onClick={switchFocus}
              title="Exit focus mode (Esc)"
              aria-keyshortcuts="Escape"
            >
              <Minimize2 />
              Exit focus
            </button>
          </div>
        )}
        <article className="paper panel">
          {starter && (
            <img className="cover" src="/cluj.webp" alt="The rooftops of Cluj in the morning sun" />
          )}
          <div className="textbody">
            <div className="row spread titleline">
              <div className="readerBookHeading">
                {book.cover && <img src={coverSrc(book)} alt="Book cover" />}
                <div>
                  <h1 lang="ro">{book.title}</h1>
                  {book.author && <p className="readerAuthor">{book.author}</p>}
                </div>
              </div>
              <AudioPrompt key={page} text={current} variant="page" />
            </div>
            {chapter && (
              <label className="chapterSelect readerChapters">
                <ListTree size={18} />
                <select
                  aria-label="Chapters"
                  value={chapter.page}
                  onChange={(e) => jumpPage(+e.target.value)}
                >
                  {chapters.map((c, i) => (
                    <option key={i} value={c.page}>
                      {'  '.repeat(c.depth)}
                      {i + 1}. {c.title}
                    </option>
                  ))}
                </select>
                <ChevronDown size={17} />
              </label>
            )}
            {book.description && (
              <details className="readerDescription">
                <summary>About this text</summary>
                <p>{book.description}</p>
              </details>
            )}
            <div className="row spread readerMeta">
              <div className="meta row">
                <Flag />
                Romanian <i /> {total.toLocaleString('en-GB')} words <i /> <Clock3 />
                {Math.max(1, Math.ceil(total / 150))} min read
              </div>
              <div className="row studyActions">
                <BilingualToggle on={bilingual} toggle={() => dual(!bilingual)} starter={starter} />
                <TranslationTest
                  key={page}
                  page={page}
                  lines={lines}
                  current={current}
                  at={sel?.start ?? spot ?? 0}
                  db={db}
                  id={id}
                  body={body}
                  offset={starts[page]}
                />
              </div>
            </div>
            <div
              className={'prose ' + (serif ? 'serif' : '')}
              lang="ro"
              style={{ fontSize: size / 16 + 'rem' }}
            >
              {chapter?.page === page &&
                normalize(current.split('\n', 1)[0]) !== normalize(chapter.title) && (
                  <h2 className="chapterHeading">{chapter.title}</h2>
                )}
              {bilingual && !focus ? (
                <Parallel
                  key={page}
                  lines={lines}
                  text={current}
                  render={renderLine}
                  reset={() => {
                    select(null)
                    begin(null)
                    edit(false)
                    point(null)
                    if (!notes) pop(false)
                  }}
                  study={(a, b) => choose(pick(a, b))}
                  db={db}
                  id={id}
                  page={page}
                  hidden={!canSee}
                />
              ) : (
                lines.map((line, i) => (
                  <p
                    key={line.start}
                    className={
                      i === 0 &&
                      chapter?.page === page &&
                      normalize(current.slice(line.start, line.end)) === normalize(chapter.title)
                        ? 'chapterHeading'
                        : undefined
                    }
                  >
                    {renderLine(line)}
                  </p>
                ))
              )}
            </div>
            {focus && pages.length > 1 && (
              <div className="focusPages row spread">
                <button disabled={!page} onClick={() => jumpPage(page - 1)}>
                  Previous page
                </button>
                <button disabled={page === pages.length - 1} onClick={() => jumpPage(page + 1)}>
                  Next page
                </button>
              </div>
            )}
            {!focus && pages.length > 1 && (
              <div className="pagination row spread">
                <button className="outline" disabled={!page} onClick={() => jumpPage(page - 1)}>
                  Previous
                </button>
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    jumpPage(position - 1)
                  }}
                >
                  <input
                    aria-label="Page number"
                    type="number"
                    min={1}
                    max={pages.length}
                    value={position || ''}
                    onChange={(e) => setPosition(+e.target.value)}
                  />{' '}
                  / {pages.length}{' '}
                  <button type="submit" className="link">
                    Go
                  </button>
                </form>
                <button
                  className="outline"
                  disabled={page === pages.length - 1}
                  onClick={() => jumpPage(page + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </div>
        </article>
        {range !== null && (
          <div className="rangebar">
            Tap the last word of the phrase{' '}
            <button className="icon" aria-label="Cancel" onClick={clear}>
              <X />
            </button>
          </div>
        )}
        <aside
          className={
            'side ' + (panel && range === null ? 'open' : '') + (notes ? ' withnotes' : '')
          }
          ref={side}
        >
          {notes && (
            <section className="panel scratch">
              <div className="row spread">
                <h2>
                  <NotebookPen />
                  Notepad
                </h2>
                <button className="icon" aria-label="Close notepad" onClick={notepad}>
                  <X />
                </button>
              </div>
              <textarea
                ref={textArea}
                rows={4}
                maxLength={50000}
                value={db[`note:${id}`] || ''}
                placeholder="Try your English translation here…"
                onChange={(e) => write(`note:${id}`, e.target.value)}
              />
              <label className="row">
                <input
                  type="checkbox"
                  checked={hidden}
                  onChange={() => {
                    hide(!hidden)
                    reveal(false)
                  }}
                />
                Hide answers until I check
              </label>
            </section>
          )}
          <section className="panel translation">
            <div className="row spread transheader">
              <h2>
                <Languages />
                Translation
              </h2>
              {sel && (
                <button
                  className="icon"
                  aria-label="Close translation"
                  onClick={() => {
                    select(null)
                    pop(false)
                    edit(false)
                    if (small) {
                      note(false)
                      hide(false)
                    }
                  }}
                >
                  <X />
                </button>
              )}
            </div>
            {sel ? (
              <>
                <div className="definition">
                  <div className="voiceTitle">
                    <h3 lang="ro" className={sel.q.length > 32 ? 'long' : ''}>
                      {sel.q}
                    </h3>
                    <AudioPrompt variant="selection" text={sel.q} />
                  </div>
                  {ignored ? (
                    <div className="ignoredNotice">
                      <strong>
                        <EyeOff size={17} /> Ignored
                      </strong>
                      <p>Excluded from reviews and statistics across all books.</p>
                      <button className="outline" onClick={() => p.setIgnored(sel.q, false)}>
                        <Undo2 size={16} />{' '}
                        {sel.q.includes(' ') ? 'Restore phrase' : 'Restore word'}
                      </button>
                    </div>
                  ) : !canSee ? (
                    <button className="outline reveal" onClick={() => reveal(true)}>
                      <Eye />
                      Check translation
                    </button>
                  ) : mode ? (
                    <div className="edit">
                      <textarea
                        rows={2}
                        maxLength={4000}
                        autoFocus
                        value={input}
                        aria-label="English meaning"
                        onChange={(e) => meaning(e.target.value)}
                      />
                      <div className="row end">
                        <button className="link" onClick={() => edit(false)}>
                          Cancel
                        </button>
                        <button
                          className="primary"
                          disabled={!input.trim()}
                          onClick={() => {
                            saveLevel(saved?.level || 4, input)
                            edit(false)
                          }}
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="answer row" aria-live="polite">
                      {label ? (
                        <span>{label}</span>
                      ) : failed ? (
                        <span>
                          Translation unavailable.{' '}
                          <button className="link" onClick={() => again(retry + 1)}>
                            Retry
                          </button>{' '}
                          or{' '}
                          <a
                            className="link"
                            href={
                              'https://translate.google.com/?sl=ro&tl=en&text=' +
                              encodeURIComponent(sel.q) +
                              '&op=translate'
                            }
                            target="_blank"
                            rel="noreferrer"
                          >
                            open Google Translate
                          </a>
                          .
                        </span>
                      ) : (
                        <span>Translating…</span>
                      )}
                      <button
                        className="icon"
                        aria-label="Edit translation"
                        onClick={() => {
                          meaning(label)
                          edit(true)
                        }}
                      >
                        <Pencil />
                      </button>
                    </div>
                  )}
                  {!ignored && canSee && !mode && (
                    <WordInfo
                      text={sel.q}
                      counts={p.encounters}
                      context={sel.context}
                      english={label}
                    />
                  )}
                  <div className="selectiontools row">
                    <button
                      className="link"
                      title="Select a phrase"
                      onClick={() => {
                        if (first) {
                          begin(first.start)
                          pop(false)
                        }
                      }}
                    >
                      <TextSelect />
                      Phrase
                    </button>
                    <span />
                    <button
                      className="link"
                      onClick={() => {
                        if (whole && whole.q === sel.q && first) choose(pick(first.start))
                        else if (whole) choose(whole)
                      }}
                    >
                      <TextQuote />
                      {whole?.q === sel.q ? 'Single word' : 'Translate sentence'}
                    </button>
                  </div>
                </div>
                {!ignored && (
                  <div className="rate">
                    <div className="row spread">
                      <h4>Familiarity</h4>
                      {saved ? (
                        <span className="saved">
                          <Check />
                          Saved
                        </span>
                      ) : (
                        <small>Press 1–4</small>
                      )}
                    </div>
                    <LevelButtons
                      active={saved?.level}
                      change={saveLevel}
                      disabled={mode || !canSee}
                      betterThan={db[`xp:${key}`]?.best ?? saved?.level ?? 5}
                    />
                    <div className="row rateFooter">
                      {colors && (
                        <div className="newLegend">
                          <i />
                          Unrated
                        </div>
                      )}
                      <IgnoreButton
                        text={sel.q}
                        onClick={() => {
                          edit(false)
                          p.setIgnored(sel.q, true)
                        }}
                      />
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="waiting">
                <BookOpen />
                <strong>Select a word or phrase</strong>
                <p>Tap a word to see its meaning and set your familiarity.</p>
              </div>
            )}
          </section>
          {!notes && (
            <section className="hint">
              <div>
                <h3>
                  <Lightbulb />
                  Reading tip
                </h3>
                <p>
                  Word ratings apply across all texts. Drag to select a phrase or tap a word and
                  choose <b>Phrase</b>.
                </p>
              </div>
              <img src="/nox-reading.svg" alt="" />
            </section>
          )}
        </aside>
      </div>
    </>
  )
}

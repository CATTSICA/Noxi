'use client'
import { PersonalDictionary } from './personal-dictionary'
import { useImmersion } from './immersion'
import { keepSense } from './lexicon'
import { impact } from './haptics'
import type { PWA } from './pwa'
import { BusyMark, Count, Placeholder } from './motion'
import { inlineMeaning, prepareLookup, sameOccurrence, type Lookup, type Reading } from './context'
import { pageFor, readingWindow } from './reading-window'
import { readingPosition } from './reading-history'
import { ReadingCompletion } from './reading-completion'
import { ReadingSettings } from './reading-settings'
import { readingStyle, type ReadingDisplay } from './reading-display'
import { accountDisplay, displayFields, displayKey } from './account-display'
import { scanExpressions } from './expressions'
import { WordInfo } from './word-info'
import { useEncounters } from './encounters'
import { TranslationTest } from './translation-test'
import { stopAudio } from './pronunciation'
import { AudioPrompt } from './audio-prompt'
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState, useCallback } from 'react'
import {
  ArrowDownToLine,
  CircleCheck,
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
  NotebookPen,
  Pencil,
  TextSelect,
  TextQuote,
  Type,
  X,
  Lightbulb,
  Trash2,
  Undo2,
  ChevronDown,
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
  levels,
} from './model'
import { type Shared, Flag, LevelButtons, useHotkeys, IgnoreButton } from './noxi'
type Props = Shared & { body: string; start?: Position; app: PWA; manageOffline(): void }
const readingLabels: Record<Reading['source'], string> = {
  context: 'In this sentence',
  suggestion: 'Likely meaning in this sentence',
  saved: 'Saved meaning',
  general: 'General meaning',
  selection: 'Translation',
}
function jump(at: number) {
  requestAnimationFrame(() => {
    const el = document.querySelector<HTMLElement>('[data-at="' + at + '"]')
    if (el) el.scrollIntoView({ block: 'center', behavior: 'instant' })
  })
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
    starter = id === 'cluj'
  const { pages, starts, chapters } = useMemo(() => {
    const starts: number[] = []
    const pages = splitPages(body, starts, book.chapters)
    const pageAt = new Map(starts.map((offset, i) => [offset, i]))
    const chapters = (book.chapters || []).map((c) => ({ ...c, page: pageAt.get(c.at) ?? 0 }))
    return { pages, starts, chapters }
  }, [body, book.chapters])
  const [initial] = useState(() => readingPosition(pages, p.start || db[`pos:${id}`]))
  const [page, setPage] = useState(initial?.page ?? 0)
  const [turnDirection, setDirection] = useState('')
  const [saving, setSaving] = useState(false)
  const downloaded = p.app.saved.includes(id)
  async function saveOffline() {
    if (downloaded) return p.manageOffline()
    if (saving) return
    setSaving(true)
    try {
      await p.app.change(book, { text: body })
      toast('Saved for offline reading on this device', true)
    } catch { toast('Couldn’t save this book. Check device storage and try again.') }
    finally { setSaving(false) }
  }
  const [markAction, animateMark] = useState(0)
  const opened = useRef(false)
  const scrolling = useRef(false)
  const pending = useRef<Position | null>(null)
  const current = pages[page] || ''
  const chapter = chapters.findLast((c) => c.page <= page)
  const [focus, setFocus] = useState(false)
  const focusAnchor = useRef<{ at: number; top: number } | null>(null)
  const enterButton = useRef<HTMLButtonElement>(null)
  const exitButton = useRef<HTMLButtonElement>(null)
  const accountSettings = useMemo(() => accountDisplay(db), [db])
  const [display, setDisplay] = useState(accountSettings)
  const { colors, phrases: recognise, onlineContext } = display
  const [bilingual, dual] = useState(false)
  const { continuous } = display
  const { left, right } = readingWindow(pages, page, continuous)
  const { lines, words: tokens, pick } = useMemo(
    () => parsePage(body, starts[left], starts[right] + pages[right].length),
    [body, starts, pages, left, right],
  )
  const testLines = useMemo(() => parsePage(current).lines, [current])
  const chapterStarts = useMemo(() => new Map(chapters.map(c => [starts[c.page], c])), [chapters, starts])
  const sliding = useRef<{ at: number; top: number } | null>(null)
  const visiblePage = useRef(page)
  const parallelPages = useMemo(() => {
    if (!bilingual || focus) return []
    return pages.slice(left, right + 1).map((text, i) => {
      const index = left + i
      return { index, lines: parsePage(body, starts[index], starts[index] + text.length).lines }
    })
  }, [pages, starts, left, right, body, bilingual, focus])
  const frequencies = useMemo(() => counts(body), [body])
  const total = eligibleCount(frequencies, p.ignored)
  const [sel, select] = useState<(Selection & { anchor?: number }) | null>(() =>
    starter && !initial ? pick(tokens[3].start) : null,
  )
  const [range, begin] = useState<number | null>(null)
  const [panel, pop] = useState(false),
    [notes, note] = useState(false),
    [settingsOpen, showSettings] = useState(false),
    [bookmarks, marks] = useState(false)
  const settingsButton = useRef<HTMLButtonElement>(null)
  const settingsAnchor = useRef<{ at: number; top: number } | null>(null)
  const [hidden, hide] = useState(false),
    [shown, reveal] = useState(false)
  const [mode, edit] = useState(false),
    [input, meaning] = useState('')
  const [answer, setAnswer] = useState<{ lookup: Lookup; result?: Reading } | null>(null)
  const [retry, again] = useState(0)
  const [drag, dragging] = useState<{ a: number; b: number } | null>(null)
  const lastPosition = useRef(initial?.when || 0)
  const [spot, point] = useState<number | null>(initial ? starts[initial.page] + initial.at : null)
  const touch = useRef(false)
  const dragRef = useRef<{ a: number; b: number } | null>(null)
  const key = normalize(sel?.q || ''),
    ignored = p.ignored.has(key),
    saved = ignored ? undefined : db[`word:${key}`]
  const mark = db[`mark:${id}`]
  const markedPercent = useMemo(
    () => (mark ? bookmarkPercent(pages, mark, frequencies.total) : ''),
    [pages, mark, frequencies.total],
  )
  const canSee = !focus && (!hidden || shown)
  const side = useRef<HTMLDivElement>(null)
  const textArea = useRef<HTMLTextAreaElement>(null)
  const tools = useRef<HTMLDivElement>(null)
  const { expressions, levels: ranges } = useMemo(
    () => scanExpressions(body, tokens, words, p.ignored, recognise),
    [body, tokens, words, p.ignored, recognise],
  )
  const first = tokens.find((x) => sel && x.start >= sel.start)
  const last = tokens.findLast((x) => sel && x.end <= sel.end)
  const match = first && expressions.get(first.start)
  const isExpression = !!match && sel?.start === match.first.start && sel?.end === match.last.end
  const anchor = tokens.find((t) => t.start === sel?.anchor) || first
  const whole = first && last ? pick(first.start, last.start, true) : null
  // Keep the lookup tied to the selection object, including its position.
  // An old network response must not appear on a second use of the same word.
  const lookup = useMemo(
    () => (sel && !ignored ? prepareLookup(sel, saved, onlineContext) : null),
    [sel, saved, ignored, onlineContext],
  )
  const target = lookup?.target
  const result = lookup?.ready || (answer && answer.lookup === lookup ? answer.result : undefined)
  const label = result?.text || ''
  const failed = !!lookup && answer?.lookup === lookup && !result
  const [position, setPosition] = useState(page + 1)
  const [small, mobile] = useState(false)
  const [dictionary, showDictionary] = useState(false)
  const beside = dictionary && !small && !focus && !notes && !mode && range===null
  const immersive = useImmersion(focus, settingsOpen, switchFocus)
  const inline =
    display.inlineTranslations && canSee && !ignored && !mode && range === null && (!small || panel)
      ? inlineMeaning(sel, result)
      : ''
  const inlineRef = useRef<HTMLSpanElement>(null)
  // An online result can arrive after the initial selection has scrolled into view.
  useLayoutEffect(() => {
    const pair = inlineRef.current
    if (!pair || !inline || settingsOpen) return
    const rect = pair.getBoundingClientRect()
    if (rect.bottom <= 0 || rect.top >= window.innerHeight + rect.height) return
    const top = (tools.current?.closest('.toolbar')?.getBoundingClientRect().bottom || 0) + 10
    const bottom =
      (small && side.current ? side.current.getBoundingClientRect().top : window.innerHeight) - 12
    if (rect.top < top || rect.bottom > bottom) {
      const room = Math.max(0, bottom - top - rect.height)
      window.scrollBy(0, rect.top - top - room / 2)
    }
  }, [inline, sel, small, settingsOpen])
  const encounter = useEncounters(
    p.cloud,
    id,
    continuous ? -1 : page,
    tokens,
    focus ? 'focus' : bilingual ? 'parallel' : 'reader',
    !focus && small && panel,
  )
  useEffect(() => {
    const media = window.matchMedia('(max-width: 860px)')
    const tablet = window.matchMedia('(min-width: 744px)')
    const change = () => mobile(media.matches && !tablet.matches)
    change()
    window.addEventListener('noxi:attached', change)
    media.addEventListener('change', change)
    tablet.addEventListener('change', change)
    return () => {
      window.removeEventListener('noxi:attached', change)
      media.removeEventListener('change', change)
      tablet.removeEventListener('change', change)
    }
  }, [])
  function updateDisplay(patch: Partial<ReadingDisplay>) {
    const next = { ...display, ...patch }
    setDisplay(next)
    for (const field of displayFields) {
      if (next[field] !== display[field]) write(displayKey(field), next[field])
    }
  }
  const place = useCallback(
    (at: number) => {
      const page = pageFor(starts, at)
      return {
        at: Math.max(0, at - starts[page]),
        when: Date.now(),
        label: body.slice(at, at + 65).trim(),
        page,
      }
    },
    [body, starts],
  )
  const recordPosition = useCallback(
    (pos: Position) => {
      pending.current = null
      scrolling.current = false
      lastPosition.current = pos.when
      write(`pos:${id}`, pos)
      if (cache.current['current:id'] !== id) write('current:id', id)
    },
    [write, id, cache],
  )
  const remember = useCallback(
    (at: number) => recordPosition(place(at)),
    [place, recordPosition],
  )
  const visibleWord = useCallback(() => {
    const elements = document.querySelectorAll<HTMLElement>('.prose [data-at]')
    const threshold = Math.min(window.innerHeight * 0.24, 165)
    let low = 0
    let high = elements.length
    while (low < high) {
      const mid = Math.floor((low + high) / 2)
      if (elements[mid].getBoundingClientRect().bottom > threshold) high = mid
      else low = mid + 1
    }
    return elements[low] ? Number(elements[low].dataset.at) : Number(elements[elements.length - 1]?.dataset.at || 0)
  }, [])
  function readingAnchor() {
    const at = visibleWord()
    const anchor = document.querySelector<HTMLElement>('[data-at="' + at + '"]')
    return { at, top: anchor?.getBoundingClientRect().top || 0 }
  }
  function openSettings() {
    if (window.scrollY > 0 || page > 0) settingsAnchor.current = readingAnchor()
    marks(false)
    showSettings(true)
  }
  // Apply edits from a second device without losing the visible sentence.
  useLayoutEffect(() => {
    if (!displayFields.some((field) => display[field] !== accountSettings[field])) return
    if ((window.scrollY > 0 || page > 0) && !settingsAnchor.current) settingsAnchor.current = readingAnchor()
    setDisplay(accountSettings)
  }, [accountSettings, display])
  // Reflow can move the current sentence by several screenfuls at larger sizes.
  useLayoutEffect(() => {
    const before = settingsAnchor.current
    if (settingsOpen || !before) return
    settingsAnchor.current = null
    const anchor = document.querySelector<HTMLElement>('[data-at="' + before.at + '"]')
    if (anchor) window.scrollBy(0, anchor.getBoundingClientRect().top - before.top)
  }, [settingsOpen, display])
  function switchFocus() {
    if (!focus) immersive.enter()
    focusAnchor.current = readingAnchor()
    stopAudio()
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
  useLayoutEffect(() => {
    if (opened.current) return
    opened.current = true
    const at = initial ? starts[initial.page] + initial.at : starts[0]
    if (initial && (initial.at > 0 || p.start || (continuous && initial.page))) jump(at)
    // Only a successfully loaded reader counts as opening a text. Refresh
    // recency even when the reader leaves without selecting or scrolling.
    remember(at)
  }, [initial, p.start, remember, continuous, starts])
  // Keep the same word at the same screen coordinate when recycling distant text.
  useLayoutEffect(() => {
    const before = sliding.current
    sliding.current = null
    if (!before || !continuous) return
    const node = document.querySelector<HTMLElement>('.prose [data-at="' + before.at + '"]')
    if (node) window.scrollBy(0, node.getBoundingClientRect().top - before.top)
  }, [page, continuous])
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const start = () => {
      scrolling.current = true
    }
    const pointer = (e: PointerEvent) => {
      if (e.target === document.documentElement) start()
    }
    const keyScroll = (e: KeyboardEvent) => {
      if (
        ['Space', 'PageDown', 'PageUp', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.code) &&
        !(e.target as HTMLElement)?.closest('textarea,input,button,select')
      )
        start()
    }
    const flush = () => {
      clearTimeout(timer)
      scrolling.current = false
      const pos = pending.current
      pending.current = null
      if (pos && (cache.current[`pos:${id}`]?.when || 0) <= pos.when) recordPosition(pos)
    }
    const move = () => {
      if (!scrolling.current) return
      // Capture before navigation can reset scrollY or remove the reader DOM.
      const at = visibleWord()
      const pos = place(at)
      pending.current = pos
      if (continuous && pos.page !== visiblePage.current) {
        const node = document.querySelector<HTMLElement>('.prose [data-at="' + at + '"]')
        if (node) sliding.current = { at, top: node.getBoundingClientRect().top }
        visiblePage.current = pos.page
        setPage(pos.page)
        setPosition(pos.page + 1)
      }
      clearTimeout(timer)
      timer = setTimeout(flush, 450)
    }
    window.addEventListener('keydown', keyScroll)
    window.addEventListener('pointerdown', pointer)
    window.addEventListener('wheel', start)
    window.addEventListener('touchmove', start)
    window.addEventListener('scroll', move)
    window.addEventListener('pagehide', flush)
    window.addEventListener('noxi:pause', flush)
    document.addEventListener('visibilitychange', flush)
    return () => {
      window.removeEventListener('keydown', keyScroll)
      window.removeEventListener('pointerdown', pointer)
      window.removeEventListener('wheel', start)
      window.removeEventListener('touchmove', start)
      window.removeEventListener('scroll', move)
      window.removeEventListener('pagehide', flush)
      window.removeEventListener('noxi:pause', flush)
      document.removeEventListener('visibilitychange', flush)
      flush()
    }
  }, [cache, id, place, recordPosition, visibleWord, continuous])
  useStudyClock(track, true)
  useEffect(() => {
    const check = (e: PointerEvent) => {
      if (!tools.current?.contains(e.target as Node)) marks(false)
    }
    document.addEventListener('pointerdown', check)
    return () => document.removeEventListener('pointerdown', check)
  }, [])
  function choose(selection: Selection | null, anchor?: number) {
    if (!selection) return
    if (selection.q.length > 3200) {
      toast('Choose up to 3,200 characters at a time.')
      return
    }
    encounter(selection.start, selection.end)
    select({ ...selection, anchor })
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
        if (inlineRef.current) return
        const el = document.querySelector<HTMLElement>('.word.chosen')
        if (!el || !side.current) return
        const rect = el.getBoundingClientRect(),
          until = side.current.getBoundingClientRect().top
        if (rect.bottom > until - 12 || rect.top < 84)
          window.scrollBy(0, rect.top - Math.max(88, until * 0.52))
      })
    }
  }
  function chooseWords(a: number, b: number) {
    // Explicit drags and the two-tap Phrase tool always keep their endpoints.
    const expression = a === b && range === null ? expressions.get(a) : undefined
    if (expression) choose(pick(expression.first.start, expression.last.start), a)
    else choose(pick(a, b))
  }
  const act = useRef(chooseWords)
  act.current = chooseWords
  useEffect(() => {
    function end() {
      const v = dragRef.current
      if (v) {
        dragRef.current = null
        dragging(null)
        act.current(v.a, v.b)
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
    if (!lookup || lookup.ready || !canSee || (!panel && small)) return
    let active = true
    lookup.resolve()
      .then((result) => {
        if (active) setAnswer({ lookup, result })
      })
      .catch(() => {
        if (active) setAnswer({ lookup })
      })
    return () => {
      active = false
    }
  }, [lookup, canSee, panel, small, retry])
  function clear() {
    if (bookmarks) {
      marks(false)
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
  const dismissTranslation = useCallback(() => {
    select(null)
    pop(false)
    edit(false)
    if (small) {
      note(false)
      hide(false)
    }
  }, [small])
  useEffect(() => {
    if (!small || !panel || !sel || focus || notes || mode || range !== null) return
    document.addEventListener('noxi:blank-tap', dismissTranslation)
    return () => document.removeEventListener('noxi:blank-tap', dismissTranslation)
  }, [small, panel, sel, focus, notes, mode, range, dismissTranslation])
  function saveLevel(n: number, edited?: string) {
    if (!sel || !key || cache.current[`ignored:${key}`]) return
    const k = `word:${key}` as const
    const now = Date.now(),
      prev = cache.current[k]
    const specific = edited !== undefined || result?.source === 'context' || result?.source === 'suggestion'
    const value: Vocab = {
      text: sel.q,
      en: (edited ?? label).trim(),
      level: n,
      context: sel.context,
      contextAt: specific || !result ? target?.at : prev?.contextAt,
      book: id,
      created: prev?.created || now,
      updated: now,
      due: 0,
      interval: 0,
      reviews: prev?.reviews || 0,
    }
    // A familiarity change in another sentence must not silently replace
    // the learner's example or translation. An explicit edit updates the card.
    const keepCard = prev?.en && target && edited === undefined && !sameOccurrence(target, prev)
    if (keepCard) {
      if (label) keepSense(p.cloud, { ...value, contextAt: sel.contextAt })
      else if (canSee && lookup) lookup.resolve().then(reading => {
        if (!cache.current[`ignored:${key}`] && cache.current[k])
          keepSense(p.cloud, { ...value, en: reading.text, contextAt: sel.contextAt })
      }).catch(() => {})
    }
    p.rate(keepCard && prev ? { ...prev, level: n } : value)
    if (!keepCard && !value.en && canSee && lookup)
      lookup.resolve()
        .then((reading) => {
          const v = cache.current[k]
          if (
            v && !v.en && v.context === value.context && v.contextAt === value.contextAt &&
            !cache.current[`ignored:${key}`]
          ) {
            const contextual = reading.source === 'suggestion' || reading.source === 'context'
            write(k, { ...v, en: reading.text, contextAt: contextual ? target?.at : undefined })
          }
        })
        .catch(() => toast('Level saved. Add an English meaning in Vocabulary.'))
    if (small) {
      pop(false)
      select(null)
    }
  }
  useHotkeys(
    (n) => {
      if (!beside && sel && canSee && !mode && range === null && (!small || panel)) saveLevel(n)
    },
    focus ? switchFocus : clear,
  )
  useEffect(() => {
    if (!focus || settingsOpen || continuous) return
    const turn = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.repeat) return
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        jumpPage(page + (e.key === 'ArrowRight' ? 1 : -1))
      }
    }
    window.addEventListener('keydown', turn)
    return () => window.removeEventListener('keydown', turn)
  }, [focus, settingsOpen, page, pages, continuous])
  const swipe = useRef((step: number) => {})
  swipe.current = step => {
    if (continuous || settingsOpen || mode || range !== null || (small && panel && !focus)) return
    jumpPage(page + step)
  }
  useEffect(() => {
    const turn = (e: Event) => swipe.current((e as CustomEvent<number>).detail)
    document.addEventListener('noxi:turn', turn)
    return () => document.removeEventListener('noxi:turn', turn)
  }, [])
  function jumpPage(to: number, where?: Position) {
    if (to < 0 || to >= pages.length) return
    if (to !== page) setDirection(to > page ? 'next' : 'previous')
    if (to !== page) impact(db['prefs:haptics'] !== false)
    stopAudio()
    sliding.current = null
    visiblePage.current = to
    setPage(to)
    edit(false)
    setPosition(to + 1)
    select(null)
    pop(false)
    begin(null)
    marks(false)
    point(where ? starts[to] + where.at : null)
    recordPosition({
      at: where?.at || 0,
      page: to,
      label: where?.label || pages[to].slice(0, 65),
      when: Date.now(),
    })
    if (where || continuous) jump(starts[to] + (where?.at ?? parsePage(pages[to]).words[0]?.start ?? 0))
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
    impact(db['prefs:haptics'] !== false, 'light')
    animateMark((n) => n + 1)
    marks(false)
    toast('Bookmark saved · ' + bookmarkPercent(pages, saved, frequencies.total) + ' through', true)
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
    const expression = expressions.get(t.start)
    const description = level === null ? 'Ignored' : level === 0 ? 'New word' : levels[level]
    const hint =
      expression && range === null
        ? expression.kind + ' · ' + body.slice(expression.first.start, expression.last.end)
        : undefined
    const savedLine = phrase && phrase > 1 && level !== null && level !== 1
    const selected =
      small && !panel && range === null
        ? false
        : drag
          ? t.start >= Math.min(drag.a, drag.b) && t.start <= Math.max(drag.a, drag.b)
          : sel && t.start >= sel.start && t.end <= sel.end
    const marked = mark && starts[mark.page] + mark.at === t.start
    const annotated = !!inline && t.start === sel?.start
    const wordClass =
      (level === null ? 'word ignored' : 'word l' + (colors ? level : 1)) +
      (colors && (expression || savedLine)
        ? ' phraseLine ' + (phrase && phrase > 1 ? 'phrase' + phrase : 'phraseAuto')
        : '') +
      (selected ? (saved && !drag ? ' chosen rated' : ' chosen') : '') +
      (linked ? (context ? ' linkedContext' : ' linkedRomanian') : '') +
      (marked ? ' marked' : '') +
      (spot === t.start ? ' spot' : '')
    return (
      <span
        key={t.start}
        role="button"
        tabIndex={0}
        data-at={t.start}
        title={hint}
        aria-description={hint ? description + '. ' + hint : description}
        ref={annotated ? inlineRef : undefined}
        className={annotated ? 'inlinePair' : wordClass}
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
            chooseWords(range ?? t.start, t.start)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            chooseWords(range ?? t.start, t.start)
          }
        }}
      >
        {annotated ? (
          <>
            {/* Keep line breaks stable during a drag. The card announces the result. */}
            <span
              className="inlineMeaning"
              lang="en"
              aria-hidden="true"
              style={drag ? { visibility: 'hidden' } : undefined}
            >
              {inline}
            </span>
            <span className={wordClass}>{t.raw}</span>
          </>
        ) : (
          t.raw
        )}
      </span>
    )
  }
  function renderLine(line: (typeof lines)[number], starts?: number[], context?: boolean) {
    const parts: React.ReactNode[] = []
    let cursor = line.start
    for (const t of line.words) {
      parts.push(body.slice(cursor, t.start), renderWord(t, starts?.includes(t.start), context))
      cursor = t.end
    }
    parts.push(body.slice(cursor, line.end))
    return parts
  }
  const remote = db[`pos:${id}`]
  const settingsTrigger = (
    <button
      ref={settingsButton}
      className="tool type"
      aria-label="Reading settings"
      aria-haspopup="dialog"
      title="Reading settings and accessibility"
      onClick={openSettings}
    >
      Aa <ChevronDown size={15} />
    </button>
  )
  return (
    <>
      {settingsOpen && (
        <ReadingSettings switches={p.switches}
          display={display}
          change={updateDisplay}
          close={() => {
            showSettings(false)
            requestAnimationFrame(() => settingsButton.current?.focus({ preventScroll: true }))
          }}
        />
      )}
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
            <b><Count value={p.progress.total} format={xpLabel} /></b>
          </button>
        </div>
        <div className="row tools" ref={tools}>
          <button
            ref={enterButton}
            className="tool focusTool"
            onClick={switchFocus}
            aria-label="Full-screen reading · Focus mode"
            title="Full-screen reading"
          >
            <Maximize2 />
            <span>Full screen</span>
          </button>
          {!focus && settingsTrigger}
          <div className="relative">
            {p.switches && !mark ? (
              <label className="tool bookmarkTool tapChoice">
                <input type="checkbox" {...{ switch: '' }} checked={false}
                  aria-label="Save bookmark" onChange={saveMark} />
                <Bookmark /><span>Bookmark</span>
              </label>
            ) : <button
              aria-label={mark ? 'Bookmark options' : 'Save bookmark'}
              aria-expanded={mark ? bookmarks : undefined}
              className={'tool bookmarkTool ' + (mark ? 'picked' : '')}
              title={mark ? 'Bookmarked at ' + markedPercent : 'Save bookmark'}
              onClick={() => {
                if (mark) marks(!bookmarks)
                else saveMark()
              }}
            >
              <Bookmark
                key={markAction}
                className={markAction ? (mark ? 'pinBookmark' : 'unpinBookmark') : undefined}
                fill={mark ? 'currentColor' : 'none'}
              />
              <span>{mark ? 'Bookmarked' : 'Bookmark'}</span>
              {mark && <b>{markedPercent}</b>}
            </button>}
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
                    impact(db['prefs:haptics'] !== false)
                    animateMark((n) => n + 1)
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
      <div
        className={'readergrid' + (focus ? ' focusReader' : '')}
        data-contrast={display.contrast}
        style={readingStyle(display)}
      >
        {focus && (
          <div className="exitStrip" data-quiet={immersive.quiet || undefined}>
            {settingsTrigger}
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
            <small>Tap the page to show controls</small>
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
                <button
                  className={'tool inlineSwitch' + (display.inlineTranslations ? ' picked' : '')}
                  aria-pressed={display.inlineTranslations}
                  aria-label="Inline translations"
                  title="Show the English meaning above a selected word"
                  onClick={() => updateDisplay({ inlineTranslations: !display.inlineTranslations })}
                >
                  {display.inlineTranslations ? <Check /> : <Type />}
                  Inline translations
                </button>
                <BilingualToggle on={bilingual} toggle={() => dual(!bilingual)} starter={starter} />
                <TranslationTest
                  key={page}
                  page={page}
                  lines={testLines}
                  current={current}
                  at={Math.max(0, (sel?.start ?? spot ?? 0) - starts[page])}
                  db={db}
                  id={id}
                  body={body}
                  offset={starts[page]}
                />
              </div>
            </div>
            {!focus && (db[`finished:${id}`] || pages.length > 1 || (p.app.available && !p.app.native)) && (
              <div className="pageTools">
                {pages.length > 1 && <div>
                  <span role="status" aria-atomic="true">Page {page + 1} of {pages.length}</span>
                  {!continuous && <span className="turnTip">Swipe to turn</span>}
                </div>}
                {db[`finished:${id}`] && <span className="finishedLabel"><CircleCheck size={16} /> Fully read</span>}
                {p.app.available && !p.app.native && (
                  <button disabled={saving} className="saveReading" onClick={saveOffline}
                    aria-label={downloaded ? 'On device, manage offline books' : 'Save offline'}>
                    {saving ? <BusyMark /> : downloaded ? <CircleCheck /> : <ArrowDownToLine />}
                    {saving ? 'Saving…' : downloaded ? 'On device' : 'Save offline'}
                  </button>
                )}
                {pages.length > 1 && <progress aria-label="Book page" value={page + 1} max={pages.length} />}
              </div>
            )}
            <div className="prose" lang="ro" key={continuous ? 'scroll' : page}
              data-turn={continuous ? undefined : turnDirection}
              data-page-swipe={!continuous && pages.length > 1 && range === null && !mode && (focus || !small || !panel) ? page : undefined}>
              {bilingual && !focus ? parallelPages.map(({ index, lines }) => (
                <React.Fragment key={index}>
                {chapterStarts.has(starts[index]) &&
                  normalize(pages[index].split('\n', 1)[0]) !== normalize(chapterStarts.get(starts[index])!.title) &&
                  <h2 className="chapterHeading">{chapterStarts.get(starts[index])!.title}</h2>}
                <Parallel
                  lines={lines}
                  text={body}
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
                  setLayout={(layout) => write('prefs:parallelLayout', layout)}
                  id={id}
                  page={index}
                  hidden={!canSee}
                />
                </React.Fragment>
              )) : lines.map(line => {
                const heading = chapterStarts.get(line.start)
                const title = heading && normalize(body.slice(line.start, line.end)) === normalize(heading.title)
                return (
                  <React.Fragment key={line.start}>
                    {heading && !title && <h2 className="chapterHeading">{heading.title}</h2>}
                    <p className={title ? 'chapterHeading' : undefined}>{renderLine(line)}</p>
                  </React.Fragment>
                )
              })}
            </div>
            {!continuous && focus && pages.length > 1 && (
              <div className="focusPages row spread">
                <button disabled={!page} onClick={() => jumpPage(page - 1)}>
                  Previous page
                </button>
                <button disabled={page === pages.length - 1} onClick={() => jumpPage(page + 1)}>
                  Next page
                </button>
              </div>
            )}
            {!continuous && !focus && pages.length > 1 && (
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
            {!focus && (!continuous || right === pages.length - 1) && <ReadingCompletion book={book} cloud={p.cloud} toast={toast} />}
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
          {small && panel && !notes && !mode && sel && (
            <SheetHandle dismiss={dismissTranslation} />
          )}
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
          {!small && !notes && !mode && !focus && range===null && (
            <div className="tabs sideTabs" role="group" aria-label="Reader side panel">
              <button aria-pressed={!beside} className={!beside?'active':''} onClick={()=>{showDictionary(false);if(side.current)side.current.scrollTop=0}}>Translation</button>
              <button aria-pressed={beside} className={beside?'active':''} onClick={()=>showDictionary(true)}>Dictionary</button>
            </div>
          )}
          {beside ? <section className="panel sideDictionary">
            <PersonalDictionary {...p} beside lookup={sel && !ignored && canSee ? {
              text:sel.q, context:sel.context, contextAt:sel.contextAt, english:label, start:sel.start
            } : undefined} />
          </section> : <>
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
                  onClick={dismissTranslation}
                >
                  <X />
                </button>
              )}
            </div>
            {sel ? (
              <>
                <div className="definition">
                  {match && anchor && (isExpression || first === last) && !mode && (
                    <div className="tabs phraseSwitch" role="group" aria-label="Translation scope">
                      <button
                        className={isExpression ? 'active' : ''}
                        aria-pressed={isExpression}
                        onClick={() => {
                          if (!isExpression)
                            choose(pick(match.first.start, match.last.start), anchor.start)
                        }}
                      >
                        {match.kind}
                      </button>
                      <button
                        className={!isExpression ? 'active' : ''}
                        aria-pressed={!isExpression}
                        onClick={() => {
                          if (isExpression) choose(pick(anchor.start))
                        }}
                      >
                        Word · <span lang="ro">{anchor.raw}</span>
                      </button>
                    </div>
                  )}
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
                      {target && saved?.en && !sameOccurrence(target, saved) && (
                        <small>Your old meaning and example will stay in Dictionary.</small>
                      )}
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
                          <button
                            className="link"
                            onClick={() => {
                              setAnswer(null)
                              again(retry + 1)
                            }}
                          >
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
                        <Placeholder label={target && onlineContext ? 'Checking sentence…' : 'Translating…'} />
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
                  {target && result && !ignored && canSee && !mode && (
                    <div className="contextInfo">
                      <details key={sel.start}>
                        <summary>{readingLabels[result.source]}</summary>
                        <p lang="ro">
                          {target.sentence.slice(0, target.at)}
                          <mark>{target.word}</mark>
                          {target.sentence.slice(target.at + target.word.length)}
                        </p>
                        {result.english && <p lang="en">{result.english}</p>}
                      </details>
                      {saved?.en && saved.en !== label && (
                        <p>On your card · <span>{saved.en}</span></p>
                      )}
                    </div>
                  )}
                  {isExpression && match?.literal && !ignored && canSee && !mode && (
                    <details className="literalMeaning" key={sel.start}>
                      <summary>Literal meaning</summary>
                      <p>{match.literal}</p>
                    </details>
                  )}
                  {!ignored && canSee && !mode && (
                    <WordInfo
                      text={sel.q}
                      counts={p.encounters}
                      context={sel.context}
                      contextAt={sel.contextAt}
                      english={label}
                    />
                  )}
                  <div className="selectiontools row">
                    <button
                      className="link"
                      title="Select a phrase"
                      onClick={() => {
                        if (anchor) {
                          begin(anchor.start)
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
                        if (whole && whole.q === sel.q && anchor) choose(pick(anchor.start))
                        else if (whole) choose(whole, anchor?.start)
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
                    <LevelButtons switches={p.switches}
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
                  {recognise && 'Tap a dotted expression for its meaning or switch to one word. '}
                  Drag to select your own phrase or tap a word and choose <b>Phrase</b>.
                </p>
              </div>
              <img src="/nox-reading.svg" alt="" />
            </section>
          )}
          </>}
        </aside>
      </div>
    </>
  )
}

// Keep the drag area separate from the scrolling definition and text editor.
function SheetHandle({ dismiss }: { dismiss(): void }) {
  const grip = useRef<{ id: number; y: number; offset: number } | null>(null)
  const moved = useRef(false)
  function reset(button: HTMLButtonElement) {
    const sheet = button.parentElement
    if (sheet) {
      sheet.style.removeProperty('translate')
      delete sheet.dataset.dragging
    }
    grip.current = null
  }
  const handle = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    const button = handle.current
    return () => { if (button && grip.current) reset(button) }
  }, [])
  return (
    <button ref={handle} className="sheetHandle" aria-label="Dismiss translation"
      onClick={e => { if (!moved.current || e.detail === 0) dismiss() }}
      onPointerDown={e => {
        if (!e.isPrimary || e.button !== 0) return
        moved.current = false
        e.currentTarget.setPointerCapture(e.pointerId)
        grip.current = { id: e.pointerId, y: e.clientY, offset: 0 }
      }}
      onPointerMove={e => {
        const drag = grip.current, sheet = e.currentTarget.parentElement
        if (!drag || drag.id !== e.pointerId || !sheet) return
        if (Math.abs(e.clientY - drag.y) > 5) moved.current = true
        drag.offset = Math.max(0, e.clientY - drag.y)
        sheet.dataset.dragging = 'true'
        sheet.style.translate = '0 ' + Math.min(drag.offset, 150) + 'px'
      }}
      onPointerUp={e => {
        const drag = grip.current
        if (!drag || drag.id !== e.pointerId) return
        const dy = e.clientY - drag.y
        reset(e.currentTarget)
        if (dy >= 58) dismiss()
      }}
      onLostPointerCapture={e => {
        if (grip.current?.id === e.pointerId) reset(e.currentTarget)
      }}
    />
  )
}

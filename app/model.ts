import { checkSyncAccount } from './offline-queue'
import { expressionGloss, scanExpressions } from './expressions'
import { translationCache } from './translation-cache'
import { quotaError, requestTranslation, type Translation } from './translation'
import type { Ledger } from './progress'
import { normalize, gloss } from './story'
export type Chapter = { title: string; at: number; depth: number }
export type Book = {
  id: string
  title: string
  kind: string
  created: number
  author?: string
  chapters?: Chapter[]
  description?: string
  cover?: string
  updated?: number
}
export type Vocab = {
  text: string
  en: string
  level: number
  created: number
  updated: number
  context: string
  contextAt?: number
  due: number
  reviews: number
  interval: number
  book: string
}
export type Position = { page: number; at: number; label: string; when: number }
export type Activity = { seconds: number; reviews: number; reviewTime?: number; word?: string }
export type Shelf = { folder: string; tags: string[] }
export type Store = import('./usage').UsageStore & import('./account-display').DisplayStore & {
  'prefs:tabs'?: import('./customise').Tab[]
  'prefs:home'?: import('./customise').Widget[]
  'prefs:haptics'?: boolean
  'prefs:parallelLayout'?: 'stacked' | 'columns'
  [x: `ignored:${string}`]: string | undefined
  [x: `example:${string}`]: import('./lexicon').Sense | undefined
  [x: `memo:${string}`]: string | undefined
  [x: `trail:${string}`]: { book: string; hits: [number, string][] } | undefined
  [x: `seen:${string}`]: Record<string, number> | undefined
  [x: `folder:${string}`]: string | undefined
  [x: `shelf:${string}`]: Shelf | undefined
  'prefs:libraryOrder'?: string
  'prefs:practiceMode'?: import('./practice').Mode
  'prefs:theme'?: 'light' | 'dark'
  [x: `xp:${string}`]: Ledger | undefined
  [x: `word:${string}`]: Vocab | undefined
  [x: `book:${string}`]: Book | undefined
  [x: `note:${string}`]: string | undefined
  [x: `finished:${string}`]: true | undefined
  [x: `pos:${string}`]: Position | undefined
  [x: `mark:${string}`]: Position | undefined
  [x: `activity:${string}`]: Activity | undefined
  'current:id'?: string
}
export const levels = ['Unrated', 'Known', 'Confident', 'Familiar', 'Learning']
export const nums = [1, 2, 3, 4]
export function day(d = new Date()) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}
export function dayBefore(n: number) {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return d
}
export async function post<T = unknown>(url: string, body: unknown, timeout = 30000, owner?: string): Promise<T> {
  const controller = new AbortController(),
    timer = setTimeout(() => controller.abort(), timeout)
  try {
    const r = await fetch('/api/' + url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json', 'x-noxi': '1',
        ...(owner ? { 'x-noxi-account': encodeURIComponent(owner) } : {}),
      },
      body: JSON.stringify(body),
      signal: controller.signal,
      keepalive: (url === 'sync' || url === 'usage') && JSON.stringify(body).length < 12000,
    })
    if (url === 'sync' && owner) checkSyncAccount(r, owner)
    const val = (await r
      .json()
      .catch(() => ({ error: 'Please refresh the page and check your connection.' }))) as T & {
      error?: string
    }
    if (!r.ok || val.error) throw new Error(val.error || 'Please try again.')
    return val
  } finally {
    clearTimeout(timer)
  }
}
// Keep numbers selectable, including grouped thousands and decimal fractions.
export const regex = /\p{N}+(?:[.,]\p{N}+)*|[\p{L}\p{M}]+(?:[-‐‑’'][\p{L}\p{M}]+)*/gu
export function activeWords(db: Store) {
  return Object.entries(db)
    .filter(([k]) => k.startsWith('word:') && !db[`ignored:${k.slice(5)}`])
    .map(([, value]) => value as Vocab)
}
export function ignoredWords(db: Store) {
  const entries = new Map<string, string>()
  for (const [k, v] of Object.entries(db))
    if (k.startsWith('ignored:') && typeof v === 'string' && v) entries.set(k.slice(8), v)
  return entries
}
export type Word = { raw: string; key: string; start: number; end: number; s: number }
export type Line = { start: number; end: number; words: Word[] }
export type Selection = {
  start: number
  end: number
  q: string
  context: string
  // UTF-16 offset in context, only for a single token selected in the reader.
  contextAt?: number
}
export function splitPages(body: string, starts?: number[], chapters?: Chapter[]) {
  const pages: string[] = []
  let offset = 0,
    index = 0
  while (offset < body.length) {
    while (chapters?.[index] && chapters[index].at <= offset) index++
    const end = chapters?.[index]?.at ?? body.length
    let limit = Math.min(offset + 2800, end)
    if (limit < end) {
      const part = body.slice(offset, limit)
      let stop = part.lastIndexOf('\n')
      if (stop < 1400)
        stop = Math.max(part.lastIndexOf('. '), part.lastIndexOf('! '), part.lastIndexOf('? '))
      if (stop < 1400) stop = part.lastIndexOf(' ')
      if (stop > 0) limit = offset + stop + 1
    }
    const p = body.slice(offset, limit).trim()
    if (p) {
      starts?.push(body.indexOf(p, offset))
      pages.push(p)
    }
    offset = limit
  }
  return pages
}
export function validChapters(chapters: unknown, length: number): chapters is Chapter[] {
  return (
    Array.isArray(chapters) &&
    chapters.length <= 5000 &&
    chapters.every(
      (c, i) =>
        c &&
        typeof c.title === 'string' &&
        c.title.trim() &&
        c.title.length <= 300 &&
        Number.isInteger(c.at) &&
        c.at < length &&
        (i === 0 ? c.at === 0 : c.at > chapters[i - 1].at) &&
        Number.isInteger(c.depth) &&
        c.depth >= 0 &&
        c.depth <= 20,
    )
  )
}

// Position.at is a character offset within a reader page. Count complete
// words before that point so bookmarks survive font and layout changes.
export function bookmarkPercent(pages: string[], pos: Position, total: number) {
  const page = Math.max(0, Math.min(pages.length - 1, pos.page))
  let before = 0
  for (let i = 0; i <= page; i++) {
    const section = pages[i] || ''
    for (const word of section.matchAll(regex)) {
      if (i === page && word.index! >= pos.at) break
      before++
    }
  }
  if (!total || !before) return '0%'
  if (before >= total - 1) return '100%'
  return Math.max(0.1, Math.min(99.9, Math.round((before * 1000) / (total - 1)) / 10)) + '%'
}
export function parsePage(p: string, fromOffset = 0, toOffset = p.length) {
  const lines: Line[] = [],
    words: Word[] = [],
    spans: { start: number; end: number }[] = []
  for (const m of p.slice(fromOffset, toOffset).matchAll(/[^\n]+/g)) {
    const start = fromOffset + m.index!,
      end = start + m[0].length
    const line: Line = { start, end, words: [] }
    for (const s of m[0].matchAll(/(?:[^.!?…]|(?<=\p{N})\.(?=\p{N}))+(?:[.!?…]+[”»"’]*)?/gu)) {
      const from = start + s.index!
      const index =
        spans.push({
          start: from + s[0].length - s[0].trimStart().length,
          end: from + s[0].length,
        }) - 1
      for (const w of s[0].matchAll(regex)) {
        const o = {
          raw: w[0],
          key: normalize(w[0]),
          start: from + w.index!,
          end: from + w.index! + w[0].length,
          s: index,
        }
        line.words.push(o)
        words.push(o)
      }
    }
    lines.push(line)
  }
  function pick(a: number, b = a, whole = false): Selection | null {
    const first = words.find((x) => x.start === Math.min(a, b)),
      last = words.find((x) => x.start === Math.max(a, b))
    if (!first || !last) return null
    const sent = spans[first.s],
      endContext = spans[last.s].end
    const start = whole ? sent.start : first.start,
      end = whole ? endContext : last.end
    return {
      start,
      end,
      q: p.slice(start, end).trim(),
      context: p.slice(sent.start, endContext).trim().slice(0, 3500),
      contextAt: !whole && first === last ? start - sent.start : undefined,
    }
  }
  return { lines, words, pick }
}
export function counts(body: string) {
  const freq = new Map<string, number>()
  let total = 0
  for (const m of body.matchAll(regex)) {
    const key = normalize(m[0])
    freq.set(key, (freq.get(key) || 0) + 1)
    total++
  }
  return { freq, total }
}
export function eligibleCount(f: ReturnType<typeof counts>, ignored: Map<string, string>) {
  let total = f.total
  for (const k of ignored.keys()) total -= f.freq.get(k) || 0
  return total
}
export function coverage(
  f: ReturnType<typeof counts>,
  known: Set<string>,
  ignored = new Map<string, string>(),
) {
  const total = eligibleCount(f, ignored)
  let n = 0
  for (const k of known) if (!ignored.has(k)) n += f.freq.get(k) || 0
  return { n, total, percent: total ? Math.round((1000 * n) / total) / 10 : 0 }
}
export function schedule(v: Vocab, level: number, now = Date.now()): Vocab {
  // A lapse resets the card to ten minutes. Shorten the gap if recall
  // has slipped, otherwise expand it according to the answer.
  const base = [0, 7, 3, 1, 10 / 1440][level]
  const factor = [0, 2.8, 2.1, 1.5, 1][level]
  const interval =
    level === 4 || level > v.level || v.interval < 1
      ? base
      : Math.min(365, Math.max(base, Math.ceil(v.interval * factor)))
  const next = new Date(now)
  if (level === 4) next.setTime(now + 600000)
  else next.setDate(next.getDate() + interval)
  return { ...v, level, reviews: v.reviews + 1, interval, updated: now, due: next.getTime() }
}
async function loadTranslation(q: string, reverse: boolean) {
  const result = await post<Translation | { useBrowser: true }>('translate', { q, reverse }, 14000)
  if (!('useBrowser' in result)) return result
  let outcome = 'success'
  try {
    return await requestTranslation(q, reverse)
  } catch (error) {
    outcome = (error as Error).message === quotaError ? 'limited' : 'failed'
    throw error
  } finally {
    void post('usage', { reverse, characters: Array.from(q).length, outcome }).catch(() => {})
  }
}
let translations = translationCache('', loadTranslation)
export function setTranslationOwner(owner: string) {
  translations = translationCache(owner, loadTranslation)
}
export function cached(q: string) {
  return expressionGloss(q)?.meaning || gloss(q) || translations.peek(q)
}
function chunks(q: string) {
  const encoder = new TextEncoder()
  const limit = 495
  if (encoder.encode(q).length <= limit) return [q]
  // Never send two halves of a known expression in separate requests.
  const { words } = parsePage(q)
  const { expressions } = scanExpressions(q, words, [], new Map())
  const units: string[] = []
  for (const token of q.matchAll(/\S+/gu)) {
    const phrase = expressions.get(token.index!)
    if (phrase && phrase.first.start < token.index!) units[units.length - 1] += ' ' + token[0]
    else units.push(token[0])
  }
  const arr: string[] = []
  let piece = ''
  let bytes = 0
  for (const unit of units) {
    const size = encoder.encode(unit).length
    if (piece && bytes + 1 + size > limit) {
      arr.push(piece)
      piece = ''
      bytes = 0
    }
    bytes += size + (piece ? 1 : 0)
    piece += (piece ? ' ' : '') + unit
  }
  if (piece) arr.push(piece)
  return arr
}
export function reverseTranslate(q: string) {
  return translations.get(q, true)
}
export async function translate(q: string) {
  const known = cached(q)
  if (known) return known
  const cache = translations
  const result: string[] = []
  for (const piece of chunks(q.trim()))
    result.push(expressionGloss(piece)?.meaning || gloss(piece) || (await cache.get(piece)))
  return result.join(' ')
}

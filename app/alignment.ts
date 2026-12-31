import { paragraphs, normalize } from './story'
import { parsePage, cached, reverseTranslate, type Store, type Word, type Line } from './model'

// Hand-aligned word groups for the included parallel story. Each entry corresponds
// to one English token and points at one or more original Romanian word indices.
export const storyLinks: (number | number[])[][] = [
  [0, 1, 3, [4, 5], 2, 6, 7, 8, 8, [9, 10], 11, 12, 13, 13, 14, 15, 15, 16, 17, [18, 19], [18, 19], 19],
  [
    0,
    0,
    1,
    1,
    2,
    3,
    3,
    4,
    5,
    4,
    12,
    13,
    14,
    16,
    15,
    11,
    [6, 7],
    8,
    8,
    9,
    10,
    10,
    18,
    18,
    17,
    19,
    20,
    21,
    21,
    22,
    23,
    23,
  ],
  [
    0,
    [0, 1],
    1,
    2,
    3,
    3,
    4,
    [4, 5, 6],
    7,
    9,
    8,
    10,
    11,
    12,
    [13, 14],
    15,
    15,
    16,
    18,
    17,
    19,
    19,
    20,
    21,
    22,
    27,
    26,
    26,
    23,
    25,
    24,
    28,
    30,
    29,
  ],
  [
    [0, 1],
    [0, 1],
    [0, 1],
    2,
    3,
    [4, 5, 6],
    [8, 9],
    7,
    10,
    10,
    11,
    12,
    14,
    13,
    [15, 16],
    17,
    18,
    19,
    20,
    [21, 22],
    20,
  ],
  [0, 0, 0, 1, 2, [3, 4], 5, 6, 7, 8, 10, 9, 12, 12, 14, 15, 16, 17, 18, 18, [19, 20], [19, 20], 21],
  [1, 1, [2, 3], 0, 4, 4, 5, 6, 6, 7, [8, 9], [8, 9], 10, [11, 12], [11, 12], [11, 12], 13, 13, 14, 14],
  [1, 3, 1, 0, 2, 4, 5, 6, 6, [7, 8], 9, 10, 10, 11, 12, 13, 14, 15, 15, 16, 17, 18, 18, 19, 20, 21, 22],
  [
    0,
    [1, 2],
    [1, 2],
    [1, 2],
    3,
    4,
    5,
    6,
    7,
    9,
    8,
    10,
    11,
    11,
    [12, 13],
    15,
    14,
    16,
    17,
    17,
    17,
    18,
    19,
    19,
  ],
]
export type LinkResult = {
  starts: number[]
  kind: 'match' | 'likely' | 'sentence' | 'passage'
  quote: string
}
const simple = (s: string) => normalize(s).normalize('NFD').replace(/\p{M}/gu, '')
const skipArticle = (s: string) => s.replace(/^(the|a|an) /, '')
const alternatives: Record<string, string[]> = {
  magazin: ['store', 'shop'],
  merg: ['go', 'going', "i'm going", 'i am going'],
  eu: ['i', "i'm"],
  lapte: ['milk'],
  cumpăr: ['buy', 'buying', "i'm buying"],
  magazinul: ['store', 'shop'],
  magazine: ['stores', 'shops'],
  la: ['to', 'at'],
  pe: ['on'],
  acasă: ['home'],
  pisici: ['cats'],
  câine: ['dog'],
  câinele: ['the dog'],
  casa: ['house', 'home'],
  mașina: ['car'],
  mașină: ['car'],
  mașini: ['cars'],
}
export async function locateRomanian(
  text: string,
  line: Line,
  en: string,
  first: number,
  last: number,
  db: Store,
  remote = reverseTranslate,
): Promise<LinkResult | null> {
  const english = parsePage(en).words
  const words = line.words
  if (!words.length || !english[first] || !english[last]) return null
  const ro = text.slice(line.start, line.end).trim()
  const result = (parts: Word[], kind: LinkResult['kind'] = 'match'): LinkResult => {
    const selected = new Set(parts)
    let from = -1,
      until = 0
    const quotes: string[] = []
    for (const w of words) {
      if (selected.has(w)) {
        if (from < 0) from = w.start
        until = w.end
      } else if (from >= 0) {
        quotes.push(text.slice(from, until))
        from = -1
      }
    }
    if (from >= 0) quotes.push(text.slice(from, until))
    return { starts: parts.map((w) => w.start), kind, quote: quotes.join(' … ') }
  }
  const story = paragraphs.findIndex(([r, e]) => r === ro && e === en)
  if (story >= 0 && storyLinks[story].length === english.length) {
    const hits = new Set(storyLinks[story].slice(first, last + 1).flat())
    return result(words.filter((_, i) => hits.has(i)))
  }
  // Constrain the search to matching sentence boundaries when the counts agree.
  const roSent = [...new Set(words.map((w) => w.s))]
  const enSent = [...new Set(english.map((w) => w.s))]
  const aligned = roSent.length === enSent.length
  const start = aligned ? roSent[enSent.indexOf(english[first].s)] : roSent[0]
  const end = aligned ? roSent[enSent.indexOf(english[last].s)] : roSent.at(-1)!
  const scope = words.filter((w) => w.s >= start && w.s <= end)
  const side = english.filter((w) => w.s >= english[first].s && w.s <= english[last].s)
  const chosen = english.slice(first, last + 1)
  if (first === 0 && last === english.length - 1) return result(words)
  if (aligned && chosen.length === side.length) return result(scope)
  const query = en.slice(english[first].start, english[last].end)
  const fraction = (side.indexOf(chosen[0]) + (chosen.length - 1) / 2) / Math.max(1, side.length - 1)
  const distance = (i: number, n: number) =>
    Math.abs((i + (n - 1) / 2) / Math.max(1, scope.length - 1) - fraction)
  const fallback = () => result(scope, aligned && start === end ? 'sentence' : 'passage')
  const candidates: { at: number; tokens: Word[]; meaning: string }[] = []
  for (let i = 0; i < scope.length; i++) {
    for (let n = 1; n <= Math.min(10, chosen.length + 3, scope.length - i); n++) {
      const tokens = scope.slice(i, i + n)
      const raw = text.slice(tokens[0].start, tokens.at(-1)!.end)
      const key = normalize(raw)
      const meanings = [db[`word:${key}`]?.en, cached(raw), ...(alternatives[key] || [])]
      if (n === 1 && (key.length >= 3 || /^[A-Z]/.test(raw))) meanings.push(raw)
      for (const m of meanings)
        if (m)
          for (const part of m.split(/[,;/]/)) {
            const meaning = normalize(part)
            if (meaning) candidates.push({ at: i, tokens, meaning })
          }
    }
  }
  function lookup(q: string) {
    const k = normalize(q)
    let top: Word[] | undefined,
      best = Infinity
    for (const c of candidates) {
      const cost =
        c.meaning === k
          ? 0
          : skipArticle(c.meaning) === skipArticle(k)
            ? 1
            : !k.includes(' ') &&
                c.tokens.length === 1 &&
                c.meaning.replace(/^(i|they|he|she|you|to|of the|the|a) /, '') === k
              ? 2
              : Infinity
      const score = cost + distance(c.at, c.tokens.length) * 0.5
      if (score < best) {
        best = score
        top = c.tokens
      }
    }
    return top
  }
  const direct = lookup(query)
  if (direct) return result(direct)
  // Multiple source words can land in a different order in the translation.
  if (chosen.length > 1 && chosen.length <= 18) {
    const links = chosen.filter((w) => !['the', 'a', 'an'].includes(w.key)).map((w) => lookup(w.raw))
    if (links.length && links.every(Boolean)) {
      const mapped = [...new Set(links.flat() as Word[])]
      const indices = mapped.map((w) => scope.indexOf(w))
      if (Math.max(...indices) - Math.min(...indices) < mapped.length + 3)
        return result(mapped, 'likely')
    }
  }
  // Never display the back-translation as if it were the original. Find the
  // returned words in the current text, allowing common Romanian inflections.
  if (new TextEncoder().encode(query).length > 495) return fallback()
  try {
    const back = parsePage(await remote(query)).words
    const keys = back.map((w) => simple(w.raw))
    if (!keys.length) return fallback()
    const forms = scope.map((w) => simple(w.raw))
    const nearest = (hits: number[], n: number) =>
      hits.sort((a, b) => distance(a, n) - distance(b, n))[0]
    const hits = forms.flatMap((_, i) => (keys.every((k, j) => k === forms[i + j]) ? [i] : []))
    if (hits.length) {
      const idx = nearest(hits, keys.length)
      return result(scope.slice(idx, idx + keys.length), 'likely')
    }
    const root = (k: string) => k.replace(/(iilor|ilor|elor|ului|urile|uri|ul|le|ii|ei|a|e|i)$/, '')
    const indices: number[] = []
    for (const k of keys) {
      const exact = forms.flatMap((s, i) => (s === k ? [i] : []))
      const similar = forms.flatMap((s, i) => (root(k).length >= 4 && root(k) === root(s) ? [i] : []))
      const index = nearest(exact.length ? exact : similar, 1)
      if (index === undefined) {
        if (
          keys.length > 1 &&
          ['eu', 'tu', 'un', 'o', 'a', 'de', 'la', 'pe', 'sa', 'se', 'in'].includes(k)
        )
          continue
        return fallback()
      }
      indices.push(index)
    }
    if (indices.length && Math.max(...indices) - Math.min(...indices) < indices.length + 3)
      return result(
        [...new Set(indices)].map((i) => scope[i]),
        'likely',
      )
  } catch {
    /* The paired sentence remains usable without the translation service. */
  }
  return fallback()
}

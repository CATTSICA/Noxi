import type { Vocab, Word } from './model'
import { phrasebook, type Gloss } from './phrasebook'
import { normalize } from './story'

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '')
const spelling = (s: string) => s.replace(/[‐‑]/g, '-')
const bySpelling = new Map<string, string>()
const firstWords = new Set<string>()
let maxWords = 0
for (const phrase of phrasebook.keys()) {
  const tokens = phrase.split(' ')
  maxWords = Math.max(maxWords, tokens.length)
  firstWords.add(fold(tokens[0]))
  bySpelling.set(fold(phrase), phrase)
}

// Only the built-in phrasebook tolerates omitted accents. Keep the original
// text and exact vocabulary keys for edits, ratings and ignored entries.
function lookup(key: string) {
  const exact = phrasebook.get(key)
  if (exact) return exact
  const form = bySpelling.get(fold(key))
  if (!form || key.length !== form.length) return
  // Allow a word typed without accents, but keep distinct accented words
  // separate (for example, "fața" and "față").
  const expected = form.split(' ')
  const parts = key.split(' ')
  if (parts.some((part, i) => part !== expected[i] && part !== fold(expected[i]))) return
  return phrasebook.get(form)
}

export function expressionGloss(text: string) {
  if (!/\s/u.test(text) || /[\r\n]/.test(text)) return
  return lookup(spelling(normalize(text)))
}

export type Expression = {
  first: Word
  last: Word
  kind: 'Idiom' | 'Expression' | 'Saved phrase'
  literal?: string
}

export function scanExpressions(
  text: string,
  words: Word[],
  vocabulary: Pick<Vocab, 'text' | 'level'>[],
  ignored: ReadonlyMap<string, string>,
  enabled = true,
) {
  const expressions = new Map<number, Expression>()
  const levels = new Map<number, number>()
  const saved = new Map<string, number>()
  const savedStarts = new Map<string, number>()
  for (const entry of vocabulary) {
    if (!/\s/u.test(entry.text)) continue
    const key = normalize(entry.text)
    const parts = key.split(' ')
    if (parts.length < 2 || ignored.has(key)) continue
    saved.set(key, entry.level)
    savedStarts.set(parts[0], Math.max(savedStarts.get(parts[0]) || 0, parts.length))
  }

  const candidates: { from: number; to: number; gloss?: Gloss }[] = []
  for (let i = 0; i < words.length; i++) {
    const first = words[i]
    const builtin = enabled && firstWords.has(fold(spelling(first.key)))
    const limit = Math.max(builtin ? maxWords : 0, savedStarts.get(first.key) || 0)
    let key = first.key
    for (let j = i + 1; j < Math.min(i + limit, words.length); j++) {
      const w = words[j]
      // Offsets and sentence IDs come from the reader. A comma, quote or line
      // break between two tokens must never silently become a space.
      if (first.s !== w.s || !/^\s+$/u.test(text.slice(words[j - 1].end, w.start))) break
      key += ' ' + w.key
      if (ignored.has(key)) continue
      const level = saved.get(key)
      if (level !== undefined)
        for (let k = i; k <= j; k++) levels.set(words[k].start, level)
      if (!enabled) continue
      const gloss = builtin && j - i < maxWords ? lookup(spelling(key)) : undefined
      // A long passage saved for study should not take over every tap in it.
      if (gloss || (level !== undefined && j - i < 8)) candidates.push({ from: i, to: j, gloss })
    }
  }

  // Longest match wins, then earliest. All words in a match share one object,
  // so clicking a different part of it always selects exactly the same span.
  candidates.sort((a, b) => b.to - b.from - (a.to - a.from) || a.from - b.from)
  for (const { from, to, gloss } of candidates) {
    const span = words.slice(from, to + 1)
    if (span.some((w) => expressions.has(w.start))) continue
    const match: Expression = {
      first: words[from],
      last: words[to],
      kind: !gloss ? 'Saved phrase' : gloss.literal ? 'Idiom' : 'Expression',
      literal: gloss?.literal,
    }
    for (const w of span) expressions.set(w.start, match)
  }
  return { expressions, levels }
}

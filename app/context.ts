import { dictionary, matches } from './grammar'
import { cached, parsePage, translate, type Selection, type Vocab } from './model'
import { gloss, normalize, sentences, story } from './story'
import { localSense, readingsFor } from './word-senses'
import { quotaError } from './translation'

export type Reading = {
  text: string
  source: 'context' | 'suggestion' | 'saved' | 'general' | 'selection'
  english?: string
}

// Only single-token picks have a context offset, including the first word (0).
// Keep one sense inline and leave examples, alternatives and long notes on the card.
export function inlineMeaning(selection: Selection | null, reading?: Reading): string {
  if (selection?.contextAt === undefined || !reading) return ''
  const first = reading.text.trim().split(/[,;]\s+|[;/\n\r]|\s+[–—]\s+/u, 1)[0].trim()
  if (first.length > 70 || first.split(/\s+/u).length > 5) return ''
  return first
}

export type Target = { sentence: string; at: number; word: string; key: string }
export type Lookup = {
  target?: Target
  ready?: Reading
  resolve: () => Promise<Reading>
}
type Card = Pick<Vocab, 'en' | 'context' | 'contextAt'>
type Translate = (q: string) => Promise<string>

const starterSentences = new Set(sentences(story).map(normalize))
const storyMeanings = new Map(Object.entries({
  masă: 'table', sare: 'jumps', se: 'itself', ridică: 'rises', aleg: 'choose',
  vine: 'comes', miros: 'smell', locul: 'the seat', trec: 'pass', uită: 'looks',
  fată: 'girl', mine: 'me', spre: 'towards', încet: 'slowly', iau: 'I take',
  pe: 'on', tare: 'loud', ridic: 'get up', prindă: 'take on', pot: 'I can',
}))

// Use the reader's offset. Searching for the first occurrence would conflate
// "Vin" and "vin" in "Vin cu o sticlă de vin."
export function wordTarget(sel: Selection): Target | undefined {
  const { q: word, context: sentence, contextAt: at } = sel
  if (at === undefined || !Number.isInteger(at) || at < 0 || !/\p{L}/u.test(word)) return
  if (sentence.slice(at, at + word.length) !== word) return
  const { words } = parsePage(sentence)
  if (words.length < 2 || !words.some((w) => w.start === at && w.raw === word)) return
  return { sentence, at, word, key: normalize(word) }
}

export function localReading(target: Target) {
  const { key, sentence, at } = target
  if (starterSentences.has(normalize(sentence))) {
    const text = storyMeanings.get(key) || gloss(target.word)
    if (text) return text
  }
  if (!readingsFor(key).length) return
  const { words } = parsePage(sentence)
  const index = words.findIndex((w) => w.start === at)
  if (index < 0) return
  function neighbours(step: number) {
    const side: string[] = []
    let previous = words[index]
    for (let i = index + step; words[i] && side.length < 6; i += step) {
      const current = words[i]
      const gap = step < 0 ? sentence.slice(current.end, previous.start) : sentence.slice(previous.end, current.start)
      if (current.s !== previous.s || /[,;:!?…—–\n]/u.test(gap)) break
      if (['dar', 'iar', 'însă', 'ci'].includes(current.key)) break
      side.push(current.key)
      previous = current
    }
    return side
  }
  return localSense(key, neighbours(-1), neighbours(1))
}

// One pair of delimiters identifies the exact occurrence even if English word
// order differs. The provider may drop them, so extraction must be conservative.
const encoder = new TextEncoder()
export function markedSentence({ sentence, at, word }: Target) {
  if (/[⟦⟧]/u.test(sentence) || sentence.slice(at, at + word.length) !== word) return
  const tagged = '⟦' + word + '⟧'
  const before = sentence.slice(0, at)
  const after = sentence.slice(at + word.length)
  const all = before + tagged + after
  if (encoder.encode(all).length <= 495) return all
  // Expand a window around the target without splitting Unicode or a word.
  const left = before.match(/\S+\s*/gu) || []
  const right = after.match(/\s*\S+/gu) || []
  let window = tagged
  let i = left.length - 1
  let j = 0
  while (i >= 0 || j < right.length) {
    if (i >= 0) {
      const candidate = left[i--] + window
      if (encoder.encode(candidate).length <= 495) window = candidate
      else i = -1
    }
    if (j < right.length) {
      const candidate = window + right[j++]
      if (encoder.encode(candidate).length <= 495) window = candidate
      else j = right.length
    }
  }
  if (/\p{L}/u.test(window.replace(tagged, ''))) return window
}

export function markedReading(target: Target, answer: string): Reading | undefined {
  const match = /^([^⟦⟧]*)⟦([^⟦⟧]+)⟧([^⟦⟧]*)$/u.exec(answer)
  if (!match || !/\p{L}/u.test(match[1] + match[3])) return
  const text = match[2].trim()
  if (
    !/\p{L}/u.test(text) || text.length > 70 || text.split(/\s+/u).length > 5 ||
    /[<>\r\n.!?;:]/u.test(text) || normalize(text) === target.key ||
    /[ăâîșțşţ]/iu.test(text) || /[<>]/.test(answer)
  ) return
  const english = (match[1] + text + match[3]).trim()
  if (normalize(english) === normalize(target.sentence)) return
  return { text, source: 'suggestion', english }
}

// For an unmarked translation, accept only one possible gloss that occurs
// verbatim as whole English words. Never guess a word by relative position.
export function alignedReading(target: Target, english: string, hints: string[] = []) {
  if (
    !english || /[⟦⟧<>]/u.test(english) ||
    normalize(english) === normalize(target.sentence) ||
    parsePage(target.sentence).words.filter((w) => w.key === target.key).length !== 1
  ) return
  const tokens = (s: string) => parsePage(s).words.map((w) => w.key).join(' ')
  const line = ' ' + tokens(english) + ' '
  const candidates = [
    ...readingsFor(target.key).map((s) => s.en),
    ...gloss(target.word).split(/[,;/]/),
    ...hints,
  ]
  const hits = new Set<string>()
  for (const hint of candidates) {
    const phrase = tokens(hint).replace(/^(to|the|an?|i|they|you) /, '')
    if (phrase.length < 3 || phrase === target.key || phrase.split(' ').length > 4) continue
    if (line.includes(' ' + phrase + ' ')) hits.add(phrase)
  }
  if (hits.size !== 1) return
  return { text: [...hits][0], source: 'suggestion' as const, english }
}

async function fromSentence(
  target: Target,
  query: string,
  read: Translate,
): Promise<Reading | undefined> {
  const answer = await read(query)
  const marked = markedReading(target, answer)
  if (marked) return marked
  if (/[⟦⟧<>]/u.test(answer)) return
  const rows = await dictionary(target.key.charCodeAt(0)).catch(() => [])
  const hints = matches(rows, target.key, target.sentence)
    .flatMap((r) => r.hint ? [r.hint] : [])
  return alignedReading(target, answer, hints)
}

export function sameOccurrence(target: Target, saved: Card) {
  return target.at === saved.contextAt && saved.context === target.sentence
}

// Preparing a lookup never starts a request. Only the visible reader calls
// resolve(), so hidden answers and focus mode do not send text for translation.
export function prepareLookup(
  sel: Selection,
  saved?: Card,
  online = true,
  read: Translate = translate,
): Lookup {
  const target = wordTarget(sel)
  const known = (reading: Reading): Lookup => ({
    target, ready: reading, resolve: async () => reading,
  })
  const general = saved?.en || cached(sel.q)
  const fallback = async (): Promise<Reading> => ({
    text: general || await read(sel.q),
    source: saved?.en ? 'saved' : target ? 'general' : 'selection',
  })
  if (!target) {
    if (general) return known({ text: general, source: 'selection' })
    if (/^\p{N}+[\p{N}.,]*$/u.test(sel.q)) return known({ text: sel.q, source: 'selection' })
    return { resolve: fallback }
  }
  if (saved?.en && sameOccurrence(target, saved))
    return known({ text: saved.en, source: 'saved' })
  const local = localReading(target)
  if (local) return known({ text: local, source: 'context', english: cached(target.sentence) })
  const aligned = alignedReading(target, cached(target.sentence))
  if (aligned) return known(aligned)

  const query = online && markedSentence(target)
  if (!query && general)
    return known({ text: general, source: saved?.en ? 'saved' : 'general' })
  async function load() {
    if (target && query) {
      try {
        const contextual = await fromSentence(target, query, read)
        if (contextual) return contextual
      } catch (error) {
        if (!general && (error as Error).message === quotaError) throw error
      }
    }
    return fallback()
  }
  // An immediate rating and a visible lookup share the same in-flight work.
  let pending: Promise<Reading> | undefined
  return {
    target,
    resolve: () => (pending ??= load().catch((error) => {
      pending = undefined
      throw error
    })),
  }
}

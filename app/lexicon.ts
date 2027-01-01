import { gloss, normalize } from './story'
import type { Store, Vocab } from './model'
import type { Cloud } from './sync'

export type Sense = Pick<Vocab, 'text' | 'en' | 'context' | 'contextAt' | 'book'>
export type Entry = {
  key: string
  text: string
  note: string
  count: number
  card?: Vocab
  senses: (Sense & { id?: string })[]
  sources: Map<string, Set<number>>
}
export const fold = (s: string) => normalize(s).normalize('NFD').replace(/\p{M}/gu, '')
const same = (a: Sense, b: Sense) =>
  a.book === b.book && a.context === b.context && a.contextAt === b.contextAt && a.en === b.en

// Additional senses and notes have their own sync keys so a flashcard review
// never replaces a different example, or resets a note from another device.
export function keepSense({ cache, write }: Pick<Cloud, 'write' | 'cache'>, item: Sense) {
  const { text, en, book, context, contextAt } = item
  if (!en.trim() && !context) return
  const key = normalize(text)
  for (const k in cache.current) {
    if (!k.startsWith('example:')) continue
    const saved = cache.current[k as `example:${string}`]
    if (saved && normalize(saved.text) === key && same(saved, item)) return
  }
  write(('example:' + crypto.randomUUID()) as `example:${string}`, {
    text,
    en,
    book,
    context,
    contextAt,
  })
}

export function dictionaryIndex(db: Store, counts: Map<string, number>, words: Vocab[]) {
  const entries = new Map<string, Entry>()
  function entry(key: string) {
    let value = entries.get(key)
    if (!value) {
      value = {
        key,
        text: key,
        note: db[`memo:${key}`] || '',
        count: counts.get(key) || 0,
        senses: [],
        sources: new Map(),
      }
      entries.set(key, value)
    }
    return value
  }
  for (const key of counts.keys()) if (!db[`ignored:${key}`]) entry(key)
  for (const word of words) {
    const key = normalize(word.text)
    if (db[`ignored:${key}`]) continue
    const current = entry(key)
    current.text = word.text
    current.card = word
    current.senses.push(word)
  }
  for (const k of Object.keys(db)) {
    if (k.startsWith('memo:') && !db[`ignored:${k.slice(5)}`]) entry(k.slice(5))
    if (k.startsWith('example:')) {
      const value = db[k as `example:${string}`]
      if (!value?.text) continue
      const key = normalize(value.text)
      if (db[`ignored:${key}`]) continue
      const current = entry(key)
      if (!current.card) current.text = value.text
      if (!current.senses.some((s) => same(s, value))) current.senses.push({ ...value, id: k })
    }
    if (k.startsWith('trail:')) {
      const trail = db[k as `trail:${string}`]
      if (!trail || (trail.book !== 'cluj' && !db[`book:${trail.book}`])) continue
      for (const [at, key] of trail.hits) {
        const current = entries.get(key)
        if (!current) continue
        if (!current.sources.has(trail.book)) current.sources.set(trail.book, new Set())
        current.sources.get(trail.book)!.add(at)
      }
    }
  }
  return entries
}

export function meanings(entry: Entry) {
  return [...new Set(entry.senses.map((s) => s.en).filter(Boolean))]
}

const collate = new Intl.Collator('ro', { sensitivity: 'accent', numeric: true })
export function browse(entries: Map<string, Entry>, q: string, filter: string, letter: string) {
  const query = fold(q)
  return Array.from(entries.values())
    .filter(
      (e) =>
        (!letter || e.key.startsWith(letter)) &&
        (filter !== 'Saved' || e.card || e.senses.length) &&
        (filter !== 'With notes' || e.note) &&
        (filter !== 'Phrases' || e.key.includes(' ')) &&
        (!query ||
          [e.text, e.note, gloss(e.key), ...e.senses.flatMap((s) => [s.en, s.context])].some((s) =>
            fold(s).includes(query),
          )),
    )
    .sort((a, b) => collate.compare(a.key, b.key))
}

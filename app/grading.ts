import { storyLinks } from './alignment'
import { paragraphs, sentences } from './story'

type Span = { start: number; end: number }
type Token = Span & { key: string; source?: string }
export type Difference = {
  attempt: Span
  reference: Span
  label: string
  reason: string
}

const aliases = new Map<string, string>()
for (const group of [
  'quiet peaceful calm tranquil',
  'begin start',
  'begins starts',
  'above over',
  'small little',
  'smell scent aroma',
  'grab take',
  'beside near',
  'shop store',
  'colour color',
  'favourite favorite',
  'centre center',
  'grey gray',
  'travelling traveling',
  'toward towards',
  'cushion pillow',
  'gold golden',
  'city town',
]) {
  const [head, ...rest] = group.split(' ')
  for (const word of rest) aliases.set(word, head)
}
const contractions: Record<string, string> = {
  "it's": 'it is',
  "i'm": 'i am',
  "you're": 'you are',
  "he's": 'he is',
  "she's": 'she is',
  "we're": 'we are',
  "they're": 'they are',
  "there's": 'there is',
  "that's": 'that is',
  "won't": 'will not',
  "can't": 'can not',
  cannot: 'can not',
}
function tokens(text: string, offset = 0, links?: string[]) {
  const result: Token[] = []
  let i = 0
  for (const m of text.matchAll(/[\p{L}\p{M}\d]+(?:['’][\p{L}\p{M}]+)*/gu)) {
    const raw = m[0].toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('’', "'")
    const expanded = Object.hasOwn(contractions, raw)
      ? contractions[raw]
      : raw.replace(/n't$/, ' not')
    const start = offset + m.index!
    for (const key of expanded.split(' ')) {
      result.push({
        key: aliases.get(key) || key,
        start,
        end: start + m[0].length,
        source: links?.[i],
      })
    }
    i++
  }
  return result
}

// Common multiword variants in the reader. Preserve original character offsets
// so that feedback always highlights the text the learner actually wrote.
const variants = [
  ['rises slowly', 'slowly rises', 'is slowly rising', 'is rising slowly'],
  ['come to life', 'come alive'],
  ['out loud', 'aloud'],
  ['is sleeping', 'sleeps'],
  ['breathe in', 'inhale'],
  ['next to', 'beside'],
]
function canonical(words: Token[]) {
  const output: Token[] = []
  for (let i = 0; i < words.length;) {
    let count = 1
    let token = words[i]
    for (const group of variants) {
      const phrase = group.find((p) => p.split(' ').every((key, j) => words[i + j]?.key === key))
      if (!phrase) continue
      count = phrase.split(' ').length
      const part = words.slice(i, i + count)
      token = {
        ...token,
        key: group[0],
        end: part.at(-1)!.end,
        source: [...new Set(part.map((w) => w.source))].join(' '),
      }
      break
    }
    output.push(token)
    i += count
  }
  return output
}

// Reuse the reader's curated word alignment. For other texts, cite the matching
// sentence only when both sides have the same number of sentences.
function referenceTokens(ro: string, en: string, offset: number) {
  const index = paragraphs.findIndex(([r, e]) => r === ro && e === en)
  if (index >= 0) {
    const words = ro.match(/[\p{L}\p{M}]+/gu)!
    const links = storyLinks[index].map((ids) =>
      [ids]
        .flat()
        .map((i) => words[i])
        .join(' '),
    )
    return tokens(en, offset, links)
  }
  const sources = sentences(ro),
    targets = sentences(en)
  let pos = 0
  if (sources.length !== targets.length) return tokens(en, offset)
  return targets.flatMap((sentence, i) => {
    const start = en.indexOf(sentence, pos)
    pos = start + sentence.length
    return tokens(sentence, offset + start).map((t) => ({ ...t, source: sources[i] }))
  })
}

function explain(actual: string, expected: string, source: string) {
  const context = source && source.length <= 160 ? '“' + source + '”' : ''
  if (!actual && /^(no|not|never)$/i.test(expected))
    return {
      label: 'Missing negative',
      reason: 'Without “' + expected + '”, the sentence says the opposite.',
    }
  if (!actual && /^(a|an|the)$/i.test(expected))
    return {
      label: 'Missing article',
      reason:
        expected.toLowerCase() === 'the'
          ? 'Use “the” for a specific noun. Romanian can attach this article to the end of the noun.'
          : 'Use “' + expected + '” before this singular countable noun.',
    }
  if (!actual)
    return {
      label: 'Missing words',
      reason: context
        ? 'Include “' + expected + '” to complete the meaning of ' + context + '.'
        : 'This part of the passage is missing. Include “' + expected + '”.',
    }
  if (!expected)
    return {
      label: 'Extra words',
      reason:
        'The reference has no equivalent for “' + actual + '”. Check whether this adds meaning.',
    }
  const lower = expected.toLowerCase(),
    given = actual.toLowerCase()
  if (/^(a|an|the)$/.test(lower) && /^(a|an|the)$/.test(given))
    return {
      label: 'Article',
      reason:
        lower === 'the'
          ? 'Use “the” for a specific person or thing here.'
          : 'Use “' + lower + '” to introduce a person or thing without specifying which one.',
    }
  if (lower === given + 's' || given === lower + 's')
    return {
      label: 'Number or agreement',
      reason:
        'Check the noun’s number or the verb’s subject. The reference uses “' + expected + '”.',
    }
  if (/\b(not|never|no)\b/i.test(expected) !== /\b(not|never|no)\b/i.test(actual))
    return {
      label: 'Negation',
      reason: 'The negative changes the meaning. Compare “' + actual + '” with “' + expected + '”.',
    }
  if (lower.split(' ').sort().join(' ') === given.split(' ').sort().join(' '))
    return { label: 'Word order', reason: 'Try the English word order “' + expected + '”.' }
  return {
    label: 'Word choice',
    reason: context
      ? 'For ' + context + ', the reference uses “' + expected + '” in place of “' + actual + '”.'
      : 'Compare “' + actual + '” with “' + expected + '” in the suggested translation.',
  }
}

// Word-level edit distance, keeping the path so omissions can be located even
// when the learner does not use the same sentence or paragraph breaks.
export function grade(attempt: string, pairs: { ro: string; en: string }[]) {
  const a = canonical(tokens(attempt))
  let reference = ''
  const b = canonical(
    pairs.flatMap(({ ro, en }) => {
      if (reference) reference += '\n\n'
      const result = referenceTokens(ro, en, reference.length)
      reference += en
      return result
    }),
  )
  if (!b.length) throw Error('Empty reference')
  const { edits, changes } = compare(a, b, attempt, reference)
  const score = edits
    ? Math.min(99, Math.round(100 * (1 - edits / Math.max(a.length, b.length))))
    : 100
  return { score, reference, changes }
}

function compare(
  a: Token[],
  b: Token[],
  attempt: string,
  reference: string,
): {
  edits: number
  changes: Difference[]
} {
  if (a.length === b.length && a.every((t, i) => t.key === b[i].key))
    return { edits: 0, changes: [] }
  // An import without line breaks can be a single book-length paragraph.
  // Align very large texts in sections to bound the edit matrix on mobile.
  if ((a.length + 1) * (b.length + 1) > 16000000) {
    const x = Math.floor(a.length / 2),
      y = Math.floor(b.length / 2)
    const left = compare(a.slice(0, x), b.slice(0, y), attempt, reference)
    const right = compare(a.slice(x), b.slice(y), attempt, reference)
    return { edits: left.edits + right.edits, changes: left.changes.concat(right.changes) }
  }
  const width = b.length + 1
  const path = new Uint8Array((a.length + 1) * width)
  const costs = Uint32Array.from({ length: width }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let diagonal = costs[0]
    costs[0] = i
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1].key === b[j - 1].key
      const substitute = diagonal + (same ? 0 : 1)
      const extra = costs[j] + 1,
        missing = costs[j - 1] + 1
      diagonal = costs[j]
      const cost = (costs[j] = Math.min(substitute, extra, missing))
      path[i * width + j] = same ? 0 : cost === substitute ? 1 : cost === extra ? 2 : 3
    }
  }
  const changes: Difference[] = []
  let i = a.length,
    j = b.length
  const step = () => (!i ? 3 : !j ? 2 : path[i * width + j])
  function range(words: Token[], from: number, to: number) {
    const start = words[from]?.start ?? words.at(-1)?.end ?? 0
    return { start, end: from < to ? words[to - 1].end : start }
  }
  while (i || j) {
    if (!step()) {
      i--
      j--
      continue
    }
    const endA = i,
      endB = j
    while ((i || j) && step()) {
      const op = step()
      if (op !== 3) i--
      if (op !== 2) j--
    }
    const left = range(a, i, endA),
      right = range(b, j, endB)
    const source = [...new Set(b.slice(j, endB).map((t) => t.source))].join(' ')
    const feedback = explain(
      attempt.slice(left.start, left.end),
      reference.slice(right.start, right.end),
      source,
    )
    changes.push({ attempt: left, reference: right, ...feedback })
  }
  return { edits: costs[b.length], changes: changes.reverse() }
}

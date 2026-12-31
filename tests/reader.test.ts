// Run with node_modules/.bin/tsx --test tests/reader.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { conjugations, matches, selectedTense, type Entry } from '../app/grammar'
import { grade } from '../app/grading'
import { paragraphs } from '../app/story'
import { encounterCounts } from '../app/encounters'
import {
  splitPages,
  activeWords,
  counts as frequency,
  coverage,
  ignoredWords,
  parsePage,
  type Store,
  type Vocab,
} from '../app/model'
import { statsFor, wordLevel } from '../app/progress'

const all = paragraphs.map(([ro, en]) => ({ ro, en }))
const first = all.slice(0, 1)
test('accepts a complete page, paragraph boundaries, contractions and common alternatives', () => {
  assert.equal(grade(all.map((p) => p.en).join(' '), all).score, 100)
  assert.equal(
    grade(
      'It is a peaceful spring morning in Cluj. The sun slowly rises over the city and the streets start to come alive!',
      first,
    ).score,
    100,
  )
})
test('links substitutions to their source and locates omissions', () => {
  const attempt = first[0].en
    .replace('quiet', 'noisy')
    .replace('sun', 'moon')
    .replace('spring ', '')
  const result = grade(attempt, first)
  assert.ok(result.score > 0 && result.score < 100)
  assert.match(result.changes[0].reason, /liniștită/)
  const last = result.changes.at(-1)!
  assert.match(last.reason, /Soarele/)
  assert.equal(attempt.slice(last.attempt.start, last.attempt.end), 'moon')
  assert.equal(result.reference.slice(last.reference.start, last.reference.end), 'sun')
  const omitted = grade(all[0].en, all)
  assert.ok(omitted.score < 20)
  assert.ok(omitted.changes.some((c) => c.label === 'Missing words'))
})
test('distinguishes extra words, negation, and unrelated attempts', () => {
  const pairs = [{ ro: 'Nu este aici.', en: 'He is not here.' }]
  assert.equal(grade('He is here.', pairs).changes[0].label, 'Missing negative')
  assert.equal(grade('He is not here today.', pairs).changes[0].label, 'Extra words')
  assert.equal(grade('green blue', pairs).score, 0)
})
test('counts distinct sessions with separate inflections', () => {
  const counts = encounterCounts({ 'seen:a': { fată: 2, fete: 1 }, 'seen:b': { fată: 1 } })
  assert.equal(counts.get('fată'), 3)
  assert.equal(counts.get('fete'), 1)
})
test('keeps exact offsets for pages beginning inside a paragraph', () => {
  const s = '  ' + 'O zi minunată. '.repeat(400)
  const starts: number[] = []
  const pages = splitPages(s, starts)
  assert.ok(pages.length > 1)
  pages.forEach((p, i) => assert.equal(s.slice(starts[i], starts[i] + p.length), p))
})
test('word forms include feminine input, irregular adjectives, nouns and verbs', () => {
  for (const [word, expected] of [
    ['liniștită', ['adj', 'liniștit', 'liniștită', 'liniștiți', 'liniștite']],
    ['frumoși', ['adj', 'frumos', 'frumoasă', 'frumoși', 'frumoase']],
    ['cărțile', ['f', 'carte', 'cărți']],
    ['mergeți', ['verb', 'merge', 'merg', 'mergi', 'merge', 'mergem', 'mergeți', 'merg']],
  ] as const) {
    assert.ok(
      lookup(word).some((row) => expected.every((v, i) => [row.kind, ...row.forms][i] === v)),
    )
  }
})

function lookup(word: string, english = '', context = '') {
  const code = word.split(' ').at(-1)!.charCodeAt(0)
  const rows: Entry[] = JSON.parse(readFileSync('public/forms/' + code + '.json', 'utf8'))
  return matches(rows, word, context, english)
}
test('inflected nouns and homographs show the appropriate gender', () => {
  assert.equal(lookup('câinele')[0].kind, 'm')
  assert.equal(lookup('cărțile')[0].kind, 'f')
  assert.equal(lookup('orașului')[0].kind, 'n')
  assert.equal(lookup('soarele', 'the sun')[0].kind, 'm')
  assert.equal(lookup('măr', 'apple')[0].kind, 'n')
  assert.equal(lookup('măr', 'apple tree')[0].kind, 'm')
  assert.deepEqual(
    lookup('măr').map((r) => r.kind),
    ['m', 'n'],
  )
  assert.deepEqual(
    lookup('sare', 'jumps, salt', all[7].ro).map((r) => r.kind),
    ['verb'],
  )
})
test('conjugations follow the six grammatical persons, including irregular tenses', () => {
  const entry = lookup('ești')[0]
  assert.equal(entry.forms[0], 'fi')
  const rows = conjugations(entry)
  assert.deepEqual(rows[0].values, ['sunt', 'ești', 'este', 'suntem', 'sunteți', 'sunt'])
  assert.deepEqual(rows.find((t) => t.name === 'Compound past')?.values, [
    'am fost',
    'ai fost',
    'a fost',
    'am fost',
    'ați fost',
    'au fost',
  ])
  assert.deepEqual(rows.find((t) => t.name === 'Present subjunctive')?.values, [
    'să fiu',
    'să fii',
    'să fie',
    'să fim',
    'să fiți',
    'să fie',
  ])
  assert.equal(rows.find((t) => t.name === 'Future')?.values[5], 'vor fi')
  assert.equal(lookup('are')[0].forms[0], 'avea')
  assert.equal(lookup('merg')[0].forms[0], 'merge')
  assert.equal(lookup('a citi')[0].forms[0], 'citi')
})
test('preselects the matching tense for a given form, including explicit auxiliaries', () => {
  for (const [word, context, expected] of [
    ['prindă', 'să prindă viață', 'Present subjunctive'],
    ['mergeam', 'Mergeam acasă.', 'Imperfect'],
    ['mers', 'Am mers la școală.', 'Compound past'],
    ['voi citi', '', 'Future'],
    ['am făcut', '', 'Compound past'],
    ['citisem', '', 'Pluperfect'],
    ['aș fi mers', '', 'Past conditional'],
  ]) {
    const verb = lookup(word).find((v) => v.verb)!
    assert.equal(conjugations(verb)[selectedTense(verb, word, context)].name, expected)
  }
})
test('impersonal verbs only supply valid forms', () => {
  const tenses = conjugations(lookup('plouă').find((v) => v.verb)!)
  assert.deepEqual(tenses[0].values.filter(Boolean), ['plouă'])
  assert.deepEqual(tenses.find((t) => t.name === 'Future')?.values.filter(Boolean), ['va ploua'])
  assert.ok(!tenses.some((t) => t.name === 'Imperative'))
})
test('a compound verb in context outranks an unrelated noun sense', () => {
  assert.deepEqual(
    lookup('citit', 'read', 'Am citit o carte.').map((r) => r.kind),
    ['verb'],
  )
})

test('names, numbers and decimal amounts are selectable and ignored across books', () => {
  const text = 'Ana are 1.250,50 lei. ANA are 42.'
  const { words, pick } = parsePage(text)
  const amount = pick(text.indexOf('1.'))
  assert.equal(amount?.q, '1.250,50')
  assert.equal(amount?.context, 'Ana are 1.250,50 lei.')
  assert.equal(words[4].key, 'ana')
  assert.equal(words.at(-1)?.key, '42')
  const db: Store = { 'ignored:ana': 'Ana', 'ignored:1.250,50': '1.250,50', 'ignored:42': '42' }
  const ignored = ignoredWords(db)
  const known = new Set(['ana', 'are'])
  assert.deepEqual(coverage(frequency(text), known, ignored), { n: 2, total: 3, percent: 66.7 })
  assert.deepEqual(coverage(frequency('Ana 42'), known, ignored), { n: 0, total: 0, percent: 0 })
  assert.equal(activeWords(db).length, 0)
  assert.equal(wordLevel(db, '42'), null)
  delete db['ignored:42']
  assert.equal(wordLevel(db, '42'), 0)
  assert.equal(activeWords(db).length, 0)
})

test('ignoring a saved card omits encounters, reviews, review time and XP without losing state', () => {
  const card: Vocab = {
    text: 'Cluj',
    en: 'Cluj',
    level: 2,
    created: 1,
    updated: 2,
    context: 'În Cluj.',
    due: 123456,
    reviews: 2,
    interval: 3,
    book: 'cluj',
  }
  const today = '2026-07-14'
  const db: Store = {
    'word:cluj': card,
    'xp:cluj': { best: 2, credits: { [today]: 14 } },
    'seen:test': { cluj: 9, în: 1 },
    'activity:2026-07-14:previous': { seconds: 125, reviews: 1 },
    'activity:2026-07-14:linked:cluj': { word: 'cluj', seconds: 0, reviewTime: 20, reviews: 1 },
    'activity:2026-07-14:linked:în': { word: 'în', seconds: 0, reviewTime: 5, reviews: 1 },
    'xp:în': { best: 4, credits: { [today]: 2 } },
  }
  const before = statsFor(db)
  assert.equal(before.reviews, 3)
  assert.equal(before.total, 16)
  db['ignored:cluj'] = 'Cluj'
  assert.equal(wordLevel(db, 'cluj'), null)
  assert.deepEqual(activeWords(db), [])
  assert.deepEqual([...encounterCounts(db)], [['în', 1]])
  const after = statsFor(db)
  assert.equal(after.reviews, 1)
  assert.equal(after.total, 2)
  assert.equal(after.days.get(today)?.reviews, 1)
  assert.equal(after.days.get(today)?.reviewTime, 5)
  assert.equal(after.days.get(today)?.seconds, 125)
  delete db['ignored:cluj']
  assert.deepEqual(statsFor(db), before)
  assert.equal(wordLevel(db, 'cluj'), 2)
  assert.equal(activeWords(db)[0], card)
  assert.equal(encounterCounts(db).get('cluj'), 9)
  delete db['xp:cluj']
  db['ignored:cluj'] = 'Cluj'
  assert.equal(statsFor(db).total, 2)
})

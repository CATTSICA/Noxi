// Run with node_modules/.bin/tsx --test tests/reader.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { grade } from '../app/grading'
import { paragraphs } from '../app/story'
import { encounterCounts } from '../app/encounters'
import { splitPages } from '../app/model'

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
    const table: string[][] = JSON.parse(
      readFileSync('public/forms/' + word.charCodeAt(0) + '.json', 'utf8'),
    )
    assert.ok(table.some((row) => row.includes(word) && expected.every((v, i) => row[i] === v)))
  }
})

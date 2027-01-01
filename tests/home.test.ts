// Run with node_modules/.bin/tsx --test tests/home.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'
import { readingHistory, readingPosition, readingPreview } from '../app/reading-history'
import { bookmarkPercent, counts, splitPages, type Book, type Store } from '../app/model'
import { starter, story } from '../app/story'

const a: Book = { id: 'a', title: 'Poveste', kind: 'Text', created: 1 }
const b: Book = { id: 'b', title: 'Poeme', kind: 'PDF', created: 2 }
const added: Book = { id: 'c', title: 'Nou', kind: 'EPUB', created: 15 }
const books = [added, b, a, starter]
const pos = (when: number, page = 0, at = 0) => ({ when, page, at, label: 'old snippet' })

test('new readers see the starter without creating reading history', () => {
  const db: Store = {}
  assert.deepEqual(readingHistory([starter], db), { featured: starter, recent: [] })
  const preview = readingPreview(starter, story)
  assert.equal(preview.pos, undefined)
  assert.equal(preview.page, 0)
  assert.equal(preview.percent, '0%')
  assert.ok(preview.snippet.startsWith('E o dimineață'))
  assert.deepEqual(db, {})
})

test('the most recent reading position wins over import order, stale IDs and bookmarks', () => {
  const db: Store = {
    'pos:a': pos(10, 4, 20), 'pos:b': pos(5), 'current:id': 'b', 'mark:b': pos(12),
    'pos:removed': pos(20),
  }
  assert.equal(readingHistory(books, db).featured, a)
  assert.deepEqual(readingHistory(books, db).recent.map(({ book }) => book.id), ['a', 'b'])
  db['pos:b'] = pos(11, 0, 0)
  assert.equal(readingHistory(books, db).featured, b)
  assert.equal(readingHistory([added, a, starter], db).featured, a)
  assert.equal(db['mark:b']?.when, 12)
})

test('a current text breaks a timestamp tie and is a fallback for older accounts', () => {
  const db: Store = { 'current:id': 'a' }
  assert.equal(readingHistory(books, db).featured, a)
  assert.equal(readingHistory(books, { ...db, 'pos:a': pos(9), 'pos:b': pos(9) }).featured, a)
  assert.equal(readingHistory(books, { 'current:id': 'removed' }).featured, added)
})

test('a repeated word in the next chapter resumes at the exact occurrence and page', () => {
  const first = 'Am citit o carte.\n\n'
  const second = '„Vin cu o sticlă de vin.” Apoi citesc.'
  const body = first + second
  const chapters = [{ title: 'I', at: 0, depth: 0 }, { title: 'II', at: first.length, depth: 0 }]
  const location = pos(20, 1, second.indexOf('vin.'))
  const preview = readingPreview({ ...a, chapters }, body, location)
  assert.equal(preview.page, 1)
  assert.equal(preview.total, 2)
  assert.equal(preview.chapter, 'II')
  assert.equal(preview.pos?.at, location.at)
  assert.equal(preview.snippet, 'vin.” Apoi citesc.')
  assert.equal(preview.percent, bookmarkPercent([first.trim(), second], location, counts(body).total))
  assert.equal(location.label, 'old snippet')
})

test('automatic page splits preserve the exact word and the end of the last page', () => {
  const body = 'La București plouă. '.repeat(400) + 'Sfârșit.'
  const pages = splitPages(body)
  assert.ok(pages.length > 2)
  const saved = pos(100, 1, pages[1].lastIndexOf('București'))
  const preview = readingPreview(a, body, saved)
  assert.equal(preview.pos?.at, saved.at)
  assert.ok(preview.snippet.startsWith('București'))
  const end = readingPreview(a, body, pos(110, pages.length - 1, pages.at(-1)!.indexOf('Sfârșit')))
  assert.equal(end.percent, '100%')
  assert.equal(end.snippet, 'Sfârșit.')
})

test('outdated offsets recover to a real word without failing on empty or unloaded text', () => {
  const pages = ['— Știu că pot.', 'Altă zi.']
  assert.equal(readingPosition(pages, pos(1, -3, -1))?.at, 2)
  assert.equal(readingPosition(pages, pos(1, 0, 4))?.at, 2)
  assert.equal(readingPosition(pages, pos(1, 0, 7))?.at, 7)
  assert.equal(readingPosition(pages, pos(1, 900, 999))?.label, 'zi.')
  assert.equal(readingPosition([], pos(1)), undefined)
  assert.equal(readingPreview(a, '', pos(1)).total, 0)
})

test('completion leaves position and bookmark intact and prioritises unfinished reading', () => {
  const db: Store = {
    'pos:a': pos(10), 'pos:b': pos(20, 2, 13), 'mark:b': pos(4, 1, 3),
    'current:id': 'b', 'finished:b': true,
  }
  const history = readingHistory(books, db)
  assert.equal(history.featured, a)
  assert.deepEqual(history.recent[0], { book: b, pos: pos(20, 2, 13) })
  db['finished:a'] = true
  assert.equal(readingHistory(books, db).featured, added)
  assert.equal(readingHistory([a,b], db).featured, b)
  delete db['finished:b']
  assert.equal(readingHistory(books, db).featured, b)
  assert.deepEqual(db['mark:b'], pos(4, 1, 3))
  assert.deepEqual(db['pos:b'], pos(20, 2, 13))
})

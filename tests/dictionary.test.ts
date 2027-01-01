import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { normalize } from '../app/story'
import { dictionaryIndex, browse, meanings, keepSense } from '../app/lexicon'
import { matches, type Entry } from '../app/grammar'
import { explain } from '../app/explain'
import { parsePage, splitPages, activeWords, type Store, type Vocab } from '../app/model'
import { pageFor, readingWindow } from '../app/reading-window'
import { accountDisplay, validDisplayChange } from '../app/account-display'

test('switching pages and continuous mode preserves word and chapter offsets, including leading space', () => {
  const part = '  În oraș, citesc o carte. '.repeat(350)
  const body = part + '\n' + part.trimStart()
  const starts: number[] = []
  const pages = splitPages(body, starts, [
    { at: 0, depth: 0, title: 'Prima' },
    { at: part.length + 1, depth: 0, title: 'A doua' },
  ])
  assert.ok(pages.length > 6)
  assert.ok(starts.includes(part.length + 1))
  assert.equal(accountDisplay({}).continuous, false)
  assert.equal(accountDisplay({ 'prefs:reader:continuous': true }).continuous, true)
  assert.equal(validDisplayChange('prefs:reader:continuous', 'false'), false)
  for (const [page, text] of pages.entries()) {
    assert.deepEqual(readingWindow(pages, page, false), { left: page, right: page })
    const { left, right } = readingWindow(pages, page, true)
    assert.ok(left <= page && page <= right && right - left < pages.length - 1)
    const normal = parsePage(text)
    const flow = parsePage(body, starts[left], starts[right] + pages[right].length)
    for (const word of normal.words) {
      const absolute = starts[page] + word.start
      assert.equal(pageFor(starts, absolute), page)
      assert.equal(flow.pick(absolute)?.q, word.raw)
      assert.equal(flow.pick(absolute)?.contextAt, normal.pick(word.start)?.contextAt)
    }
  }
})

test('personal entries retain card, other meanings, notes and distinct positions, excluding ignored words', () => {
  const word: Vocab = {
    text: 'masă',
    en: 'table',
    context: 'La o masă.',
    book: 'cluj',
    level: 2,
    created: 1,
    updated: 1,
    due: 5,
    interval: 2,
    reviews: 2,
  }
  const db: Store = {
    'word:masă': word,
    'memo:masă': 'Bucătărie',
    'ignored:nox': 'Nox',
    'trail:a': {
      book: 'cluj',
      hits: [
        [8, 'masă'],
        [8, 'masă'],
        [21, 'masă'],
        [3, 'nox'],
      ],
    },
    'trail:b': { book: 'removed', hits: [[8, 'masă']] },
  }
  const cloud = {
    cache: { current: db },
    write(k: keyof Store, value: unknown) {
      Object.assign(db, { [k]: value })
    },
  }
  const other = { ...word, en: 'meal', context: 'Venim la masă.' }
  keepSense(cloud, other)
  keepSense(cloud, other)
  const entries = dictionaryIndex(
    db,
    new Map([
      ['masă', 3],
      ['nox', 1],
      ['măr', 1],
    ]),
    activeWords(db),
  )
  assert.deepEqual(meanings(entries.get('masă')!), ['table', 'meal'])
  assert.deepEqual(entries.get('masă')?.sources, new Map([['cluj', new Set([8, 21])]]))
  assert.equal(entries.has('nox'), false)
  for (const q of ['masa', 'bucatarie', 'venim', 'meal'])
    assert.equal(browse(entries, q, 'All', '')[0].key, 'masă')
  assert.equal(browse(entries, '', 'With notes', '').length, 1)
  assert.equal(browse(entries, '', 'All', 'm').length, 2)
  assert.equal(Object.keys(db).filter((k) => k.startsWith('example:')).length, 1)
  assert.deepEqual(db['word:masă'], word)
})

test('grammar points identify articles, adjective agreement, compound verbs and inverted liking', () => {
  function why(text: string, context: string, en = '') {
    const rows: Entry[] = JSON.parse(
      readFileSync('public/forms/' + text.charCodeAt(0) + '.json', 'utf8'),
    )
    return explain(text, context, context.indexOf(text), matches(rows, normalize(text), context, en))
      .map((p) => p.why)
      .join(' ')
  }
  assert.match(why('cartea', 'Îmi place cartea.'), /definite article/)
  assert.match(why('cărțile', 'Îmi plac cărțile.'), /plural noun/)
  assert.match(why('neagră', 'O pisică neagră doarme.'), /feminine singular/)
  assert.match(why('mers', 'Am mers la școală.'), /compound past/)
  assert.match(why('place', 'Îmi place cartea.'), /thing liked/)
  assert.match(why('îmi', 'Azi îmi plac merele.'), /plac for several/)
  assert.deepEqual(explain('xyz', 'xyz', 0, []), [])
})

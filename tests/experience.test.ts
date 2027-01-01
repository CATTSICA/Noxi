import test from 'node:test'
import assert from 'node:assert/strict'
import { articleFromHash } from '../app/shortcut'
import { tabs, tabOrder, homeOrder, move, defaultWidgets, validOrder } from '../app/customise'

test('navigation keeps each destination exactly once and never mutates the defaults', () => {
  const reordered = move(tabOrder(undefined), 5, -5)
  assert.equal(reordered[0], 'Statistics')
  assert.deepEqual(tabs, ['Home', 'Library', 'Reader', 'Vocabulary', 'Flashcards', 'Statistics'])
  assert.deepEqual(tabOrder(JSON.parse(JSON.stringify(reordered))), reordered)
  for (const bad of [null, [], ['Home'], ['Home', ...tabs.slice(0, 5)], [...tabs, 'more'], 'reader'])
    assert.deepEqual(tabOrder(bad), tabs)
  assert.deepEqual(move(reordered, 0, -1), reordered)
})
test('custom dashboard preserves order and rejects reports, duplicates and empty layouts', () => {
  assert.deepEqual(homeOrder(['shelf', 'feature']), ['shelf', 'feature'])
  for (const bad of [['review', 'review'], [], ['usage'], ['feature', 'health'], { home: 'today' }]) {
    assert.equal(validOrder(bad, defaultWidgets, true), false)
    assert.deepEqual(homeOrder(bad), defaultWidgets)
  }
})
test('Safari shortcut accepts public article URLs while keeping nested URL encoding intact', () => {
  const link = 'https://ro.wikipedia.org/wiki/Limba_rom%C3%A2n%C4%83?q=a+b&encoded=%26'
  assert.equal(articleFromHash('#import=' + encodeURIComponent(link + '#section')), link)
  assert.equal(articleFromHash('#import=' + link), link)
  for (const invalid of [
    '#library',
    '#import=',
    '#import=javascript:alert(1)',
    '#import=%zz',
    '#import=http://localhost/',
    '#import=https://u:p@ex.org/',
    '#import=https://127.0.0.1/',
    '#import=https://app.chatgpt.site/',
  ]) {
    assert.equal(articleFromHash(invalid), undefined)
  }
})

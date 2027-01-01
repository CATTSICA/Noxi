// Run with node_modules/.bin/tsx --test tests/mobile.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'
import { accountDisplay, displayFields, displayKey, legacyDisplay, validDisplayChange, type DisplayStore } from '../app/account-display'
import { readDisplay } from '../app/reading-display'
import { readingHistory, readingPosition } from '../app/reading-history'
import { statsFor, award } from '../app/progress'
import type { Store } from '../app/model'

function browser(raw: string | null) {
  const values = new Map<string, string>()
  if (raw !== null) values.set('lumi-display', raw)
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
  }
}

test('migration imports each previous website preference once and preserves newer account fields', () => {
  const device = browser(JSON.stringify({
    size: 23, serif: true, colors: false, highlightVersion: 2, onlineContext: false, inlineTranslations: true,
  }))
  const initial: DisplayStore = { 'prefs:reader:size': 31 }
  const changes = legacyDisplay(initial, 'first', device)
  assert.equal(changes.length, displayFields.length - 1)
  assert.equal(changes.every(({ stamp }) => stamp === 1), true)
  const synced = { ...initial, ...Object.fromEntries(changes.map(({ k, data }) => [k, data])) }
  const display = accountDisplay(synced)
  assert.equal(display.size, 31)
  assert.equal(display.font, 'lora')
  assert.equal(display.colors, false)
  assert.equal(display.onlineContext, false)
  assert.equal(display.inlineTranslations, true)
  assert.deepEqual(legacyDisplay(synced, 'first', device), [])
  assert.deepEqual(legacyDisplay({}, 'second', device), [])
})

test('empty, blocked and corrupt storage never seeds the server with defaults', () => {
  for (const raw of [null, 'not JSON', 'false', '[]', 'null']) {
    assert.deepEqual(legacyDisplay({}, 'me', browser(raw)), [])
  }
  assert.deepEqual(legacyDisplay({}, 'me', {
    getItem() { throw Error('disabled') }, setItem() { throw Error('disabled') },
  }), [])
  assert.deepEqual(accountDisplay({}), readDisplay(null))
})

test('independent edits on iPhone, iPad and web merge by setting and survive JSON round trips', () => {
  const phone = { 'prefs:reader:size': 30, 'prefs:reader:inlineTranslations': true } as const
  const pad = { 'prefs:reader:line': 2.4, 'prefs:reader:font': 'plex' } as const
  const web = { 'prefs:reader:contrast': 'high', 'prefs:reader:colors': false } as const
  const merged = accountDisplay(JSON.parse(JSON.stringify({ ...pad, ...phone, ...web })))
  assert.deepEqual(merged, accountDisplay({ ...web, ...phone, ...pad }))
  assert.deepEqual(merged, { ...readDisplay(null), size: 30, inlineTranslations: true,
    line: 2.4, font: 'plex', contrast: 'high', colors: false })
  for (const name of displayFields) assert.equal(validDisplayChange(displayKey(name), merged[name]), true)
  assert.equal(validDisplayChange('prefs:reader:font', 'unknown'), false)
  assert.equal(validDisplayChange('prefs:reader:size', -1), false)
  assert.equal(validDisplayChange('prefs:reader:onlineContext', 'false'), false)
  assert.equal(validDisplayChange('prefs:reader:bogus', 'no'), false)
})

test('the same account snapshot gives all devices matching XP, levels, reviews and resume offsets', () => {
  const today = Date.now()
  const db: Store = {
    'prefs:parallelLayout': 'columns', 'prefs:theme': 'dark', 'prefs:practiceMode': 'Listening',
    'prefs:libraryOrder': 'Newest', 'current:id': 'b', 'note:b': 'notes',
    'pos:b': { page: 0, at: 9, when: today, label: 'carte' },
    'mark:b': { page: 0, at: 0, when: today, label: 'Citesc' },
    'book:b': { id: 'b', title: 'Carte', kind: 'Text', created: 1 },
    'activity:2026-04-04:phone': { seconds: 200, reviews: 0 },
    'activity:2026-04-04:pad:carte': { seconds: 0, word: 'carte', reviews: 2, reviewTime: 30 },
  }
  for (let i = 0; i < 10; i++) db[`xp:entry${i}`] = award(undefined, 1, null, today).ledger
  for (const device of [db, JSON.parse(JSON.stringify(db)) as Store]) {
    const stats = statsFor(device)
    assert.equal(stats.total, 100)
    assert.equal(stats.level, 2)
    assert.equal(stats.reviews, 2)
    assert.equal(stats.days.get('2026-04-04')?.seconds, 200)
    assert.equal(readingHistory([device['book:b']!], device).featured.id, 'b')
    assert.equal(readingPosition(['Citesc o carte.'], device['pos:b'])?.at, 9)
    assert.equal(device['mark:b']?.at, 0)
    assert.equal(device['prefs:theme'], 'dark')
    assert.equal(device['prefs:practiceMode'], 'Listening')
  }
})

// Run with node_modules/.bin/tsx --test tests/monitoring.test.ts
import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { meteredLookup, recordUsage, browserEvent } from '../app/api/usage/meter'
import { fileStorage, storageReport } from '../app/api/health/storage'
import { counters, usageFor, utcDate } from '../app/usage'
import { backupStatus, matchesExport, prepareBackup } from '../app/backup'
import { readDisplay } from '../app/reading-display'
import { setTranslationOwner, translate, type Store } from '../app/model'
import { quotaError } from '../app/translation'

function database(t: TestContext) {
  const sqlite = new DatabaseSync(':memory:')
  t.after(() => sqlite.close())
  for (const name of ['0000_lonely_catseye', '0001_small_ultimo'])
    sqlite.exec(readFileSync('drizzle/' + name + '.sql', 'utf8'))
  const db = {
    prepare(sql: string) {
      const stmt = sqlite.prepare(sql)
      return {
        bind(...args: SQLInputValue[]) {
          return { first: async () => stmt.get(...args), run: async () => stmt.run(...args) }
        },
      }
    },
    batch: async (rows: { run: () => Promise<unknown> }[]) => Promise.all(rows.map((row) => row.run())),
  } as unknown as D1Database
  function usage(owner: string): Store {
    const rows = sqlite.prepare('SELECT k,data FROM records WHERE owner=?').all(owner)
    return Object.fromEntries(rows.map(({ k, data }) => [String(k), JSON.parse(String(data))]))
  }
  return { db, sqlite, usage }
}
const event = { outcome: 'success' as const, characters: 5, browser: false, reverse: false }

test('daily metering separates account cache hits, characters, directions and owners', async (t) => {
  const { db, usage } = database(t)
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => {
    calls++
    return Response.json({ responseStatus: 200, responseData: { translatedText: 'morning' } })
  })
  await meteredLookup(db, 'elsie', 'dimineață', false)
  await meteredLookup(db, 'elsie', ' Dimineață ', false)
  await meteredLookup(db, 'elsie', 'morning', true)
  await meteredLookup(db, 'other', 'dimineață', false)
  assert.equal(calls, 3)
  assert.deepEqual(usageFor(usage('elsie'), 1).total, {
    requests: 2, characters: 16, reverse: 1, cached: 1, browser: 0, failed: 0, limited: 0,
  })
  assert.equal(usageFor(usage('other'), 1).total.requests, 1)
  assert.doesNotMatch(JSON.stringify(usage('elsie')), /morning|dimineață/)
})

test('provider errors and quota events are counted once and keep their original error', async (t) => {
  const { db, usage } = database(t)
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => {
    if (++calls === 1) return new Response('', { status: 429 })
    throw new Error('offline')
  })
  await assert.rejects(meteredLookup(db, 'one', 'abc', false), { message: quotaError })
  await assert.rejects(meteredLookup(db, 'one', 'abc', false), /offline/)
  const { total } = usageFor(usage('one'), 1)
  assert.equal(total.requests, 2)
  assert.equal(total.limited, 1)
  assert.equal(total.failed, 1)
  assert.equal(total.cached, 0)
})

test('a metrics outage cannot break a translation or send another provider request', async (t) => {
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => {
    calls++
    return Response.json({ responseStatus: 200, responseData: { translatedText: 'book' } })
  })
  const broken = { prepare() { throw Error('storage unavailable') } } as unknown as D1Database
  assert.equal((await meteredLookup(broken, 'owner', 'carte', false)).answer, 'book')
  assert.equal(calls, 1)
})

test('concurrent increments create one daily row with a new sync revision per change', async (t) => {
  const { db, sqlite, usage } = database(t)
  const now = Date.parse('2026-01-03T00:01:00Z')
  const yesterday = now - 120000
  await Promise.all(Array.from({ length: 25 }, () => recordUsage(db, 'owner', event, now)))
  assert.equal(sqlite.prepare('SELECT max(rev) AS n FROM records').get()?.n, 25)
  await recordUsage(db, 'owner', { ...event, browser: true }, yesterday)
  await recordUsage(db, 'owner', event, now - 7 * 86400000)
  await recordUsage(db, 'owner', event, now - 30 * 86400000)
  assert.equal(utcDate(yesterday), '2026-01-02')
  const data = usage('owner')
  assert.equal(Object.keys(data).length, 4)
  assert.equal(usageFor(data, 1, now).total.requests, 25)
  assert.equal(usageFor(data, 7, now).total.requests, 26)
  assert.equal(usageFor(data, 7, now).total.browser, 1)
  assert.equal(usageFor(data, 30, now).total.requests, 27)
  assert.equal(usageFor({}, 7, now).updated, 0)
  assert.equal(counters({ ...event, outcome: 'cached' }).characters, 0)
})

test('a browser retry reports only validated aggregate inputs and cached answers skip requests', async (t) => {
  const sent: unknown[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    if (url === '/api/translate') return Response.json({ useBrowser: true })
    if (url === '/api/usage') {
      sent.push(JSON.parse(String(options.body)))
      return Response.json({ ok: true })
    }
    return Response.json({ responseStatus: 200, responseData: { translatedText: 'notebook' } })
  })
  setTranslationOwner('monitoring')
  assert.equal(await translate('caietul'), 'notebook')
  assert.equal(await translate('caietul'), 'notebook')
  assert.deepEqual(sent, [{ outcome: 'success', reverse: false, characters: 7 }])
  assert.deepEqual(browserEvent(sent[0]), { ...event, characters: 7, browser: true })
  for (const invalid of [null, {}, { ...event, outcome: 'cached' }, { ...event, characters: -1 },
    { ...event, characters: 501 }, { ...event, reverse: 1 }]) assert.equal(browserEvent(invalid), null)
})

test('out-of-order responses keep the latest sync timestamp and count every attempt', async (t) => {
  const { db, sqlite, usage } = database(t)
  const now = Date.parse('2026-02-01T10:00:00Z')
  await recordUsage(db, 'one', event, now)
  await recordUsage(db, 'one', event, now - 100)
  const result = usageFor(usage('one'), 1, now)
  assert.equal(result.updated, now)
  assert.equal(result.total.requests, 2)
  assert.equal(sqlite.prepare('SELECT stamp FROM records').get()?.stamp, now)
})

test('storage report scopes files, UTF-8 byte counts and cached results to one account', async (t) => {
  const { db, sqlite } = database(t)
  const owner = 'user/1'
  await recordUsage(db, 'other', event)
  sqlite.prepare('INSERT INTO records(owner,k,data,stamp) VALUES(?,?,?,1)').run(owner, 'note:a', '"ș"')
  sqlite.prepare('INSERT INTO records(owner,k,data,stamp) VALUES(?,?,?,2)').run(owner, 'note:b', 'null')
  sqlite.prepare('INSERT INTO translations VALUES(?,?,?,?)').run(owner, 'key', 'hi', 12)
  sqlite.prepare('INSERT INTO translations VALUES(?,?,?,?)').run('other', 'key', 'hello', 12)
  const bucket = {
    async list({ prefix, cursor }: { prefix: string; cursor?: string }) {
      assert.equal(prefix, 'library/user%2F1/')
      return cursor
        ? { objects: [{ key: prefix + 'a.jpg', size: 9 }], truncated: false }
        : { objects: [{ key: prefix + 'a.txt', size: 25 }], truncated: true, cursor: 'next' }
    },
  } as unknown as R2Bucket
  const report = await storageReport(db, bucket, owner)
  assert.deepEqual(report.library, { texts: 1, textBytes: 25, covers: 1, coverBytes: 9 })
  assert.deepEqual({ ...report.records }, { entries: 1, bytes: 4 })
  assert.deepEqual({ ...report.translations }, { entries: 1, bytes: 2 })
  assert.equal((await storageReport(undefined, undefined, owner)).records, null)
  const unavailable = { list: async () => { throw Error('offline') } } as unknown as R2Bucket
  assert.equal((await storageReport(db, unavailable, owner)).library, null)
  await assert.rejects(fileStorage(unavailable, owner))
  sqlite.exec('DROP TABLE translations')
  const partial = await storageReport(db, bucket, owner)
  assert.equal(partial.translations, null)
  assert.deepEqual(partial.library, report.library)
  assert.deepEqual(partial.records, report.records)
})

test('backup includes texts, images, settings and study data, excludes usage and verifies exact bytes', async (t) => {
  const settings = readDisplay('{"size":24,"onlineContext":false}')
  const db: Store = {
    'book:test': { id: 'test', kind: 'Text', title: 'Carte', cover: 'art', created: 1 },
    'finished:test': true, 'note:test': 'Eu citesc.', 'pos:test': { page: 0, at: 2, label: 'here', when: 2 },
    'usage:2026-01-01': { ...counters(event), updated: 3 },
  }
  t.mock.method(globalThis, 'fetch', async (url: string) => url.includes('cover=')
    ? new Response(new Uint8Array([255, 216, 255]), { headers: { 'content-type': 'image/jpeg' } })
    : new Response('O carte.\n„Știu.”'))
  const { file, receipt } = await prepareBackup(db, 3, settings, () => {})
  const snapshot = JSON.parse(await file.text())
  assert.equal(snapshot.records['usage:2026-01-01'], undefined)
  assert.equal(snapshot.records['finished:test'], true)
  assert.equal(snapshot.records['note:test'], 'Eu citesc.')
  assert.deepEqual(snapshot.records['pos:test'], db['pos:test'])
  assert.deepEqual(snapshot.settings, settings)
  assert.equal(snapshot.library[0].text, 'O carte.\n„Știu.”')
  assert.equal(snapshot.library[0].cover, 'data:image/jpeg;base64,/9j/')
  assert.equal(await matchesExport(file, receipt), true)
  assert.equal(await matchesExport(new Blob([(await file.text()).replace('Carte', 'CarTe')]), receipt), false)
  const synced = { revision: 3, status: 'Synced', pending: 0 }
  assert.equal(backupStatus(receipt, settings, synced), 'Download requested')
  receipt.verified = Date.now()
  assert.equal(backupStatus(receipt, settings, synced), 'File verified')
  assert.match(backupStatus(receipt, settings, { ...synced, revision: 4 }), /Changes/)
  assert.match(backupStatus(receipt, settings, { ...synced, pending: 1 }), /Changes/)
  assert.match(backupStatus(receipt, { ...settings, size: 28 }, synced), /Changes/)
  assert.match(backupStatus(null, settings, synced), /No export/)
})

test('missing files and interrupted downloads never return a partial backup', async (t) => {
  const db: Store = { 'book:x': { id: 'x', title: 'missing', created: 1, kind: 'PDF' } }
  t.mock.method(globalThis, 'fetch', async () => new Response('Error', { status: 404 }))
  await assert.rejects(prepareBackup(db, 1, readDisplay(null), () => {}), /missing/)
  await assert.rejects(prepareBackup(db, 1, readDisplay(null), () => {}, AbortSignal.abort()))
})

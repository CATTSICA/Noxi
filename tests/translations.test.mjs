import 'fake-indexeddb/auto'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { lookup } from '../app/api/translate/cache.ts'
import { translationCache } from '../app/translation-cache.ts'
import { lifetime, quotaError } from '../app/translation.ts'
import { cached, reverseTranslate, setTranslationOwner, translate } from '../app/model.ts'

const value = (answer) => ({ answer, expires: Date.now() + lifetime })

test('coalesces requests, reuses normalized phrases after reload and separates owner, direction, punctuation and accents', async () => {
  let calls = 0
  const load = async () => value('answer ' + ++calls)
  const tab = translationCache('one', load)
  const results = await Promise.all(
    ['  Ţara   mea ', 'țara mea', 'Țara MEA'].map((t) => tab.get(t)),
  )
  assert.deepEqual(results, ['answer 1', 'answer 1', 'answer 1'])
  assert.equal(tab.peek('ȚARA MEA'), 'answer 1')
  const afterReload = translationCache('one', load)
  assert.equal(await afterReload.get('țara mea'), 'answer 1')
  assert.equal(await afterReload.get('țara mea', true), 'answer 2')
  assert.equal(await afterReload.get('țara mea?'), 'answer 3')
  assert.equal(await afterReload.get('tara mea'), 'answer 4')
  assert.equal(await translationCache('two', load).get('țara mea'), 'answer 5')
  assert.equal(calls, 5)
})

test('uses the committed result when another tab requests the same translation at once', async (t) => {
  let calls = 0
  const queues = new Map()
  const descriptor = Object.getOwnPropertyDescriptor(navigator, 'locks')
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: {
      request(key, run) {
        const next = (queues.get(key) || Promise.resolve()).then(run)
        queues.set(key, next)
        return next
      },
    },
  })
  t.after(() =>
    descriptor ? Object.defineProperty(navigator, 'locks', descriptor) : delete navigator.locks,
  )
  const load = async () => value(String(++calls))
  const tabs = [translationCache('tabs', load), translationCache('tabs', load)]
  assert.deepEqual(await Promise.all(tabs.map((tab) => tab.get('dimineți'))), ['1', '1'])
  assert.equal(calls, 1)
})

test('does not retain an expired value or a rejected, empty or warning response', async () => {
  let calls = 0
  const cache = translationCache('failures', async () => {
    switch (++calls) {
      case 1:
        throw Error('server unavailable')
      case 2:
        return value('   ')
      case 3:
        return value('MYMEMORY WARNING: quota')
      case 4:
        return { answer: 'old', expires: Date.now() - 1 }
      default:
        return value('fresh')
    }
  })
  for (let i = 0; i < 3; i++) await assert.rejects(cache.get('înghețată'))
  assert.equal(await cache.get('înghețată'), 'old')
  assert.equal(cache.peek('înghețată'), '')
  assert.equal(await cache.get('înghețată'), 'fresh')
  assert.equal(await cache.get('înghețată'), 'fresh')
  assert.equal(calls, 5)
})

test('glossary, long passages and reverse selections share the browser cache across reader sessions', async (t) => {
  const sent = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/api/translate')
    const { q, reverse } = JSON.parse(options.body)
    assert.ok(Buffer.byteLength(q) <= 500)
    sent.push(q)
    return Response.json(value(reverse ? 'înapoi' : 'translation'))
  })
  setTranslationOwner('long')
  assert.ok(await translate('bună dimineața'))
  assert.equal(sent.length, 0)
  const text = 'Întotdeauna '.repeat(100).trim()
  const answer = await translate(text)
  const first = sent.length
  assert.ok(first > 0)
  await Promise.all([translate(text), translate(text)])
  setTranslationOwner('long')
  assert.equal(await translate(text), answer)
  assert.equal(sent.length, first)
  await translate('Târgoviște')
  assert.equal(cached('Târgoviște'), 'translation')
  assert.equal(await reverseTranslate('Târgoviște'), 'înapoi')
  setTranslationOwner('long')
  assert.equal(await reverseTranslate('Târgoviște'), 'înapoi')
  assert.equal(sent.length, first + 2)
})

function database(t) {
  const sqlite = new DatabaseSync(':memory:')
  t.after(() => sqlite.close())
  for (const name of ['0000_lonely_catseye', '0001_small_ultimo'])
    sqlite.exec(readFileSync('drizzle/' + name + '.sql', 'utf8'))
  const db = {
    prepare(sql) {
      const stmt = sqlite.prepare(sql)
      return {
        bind(...args) {
          return { first: () => stmt.get(...args), run: () => stmt.run(...args) }
        },
      }
    },
    batch: (rows) => rows.map((r) => r.run()),
  }
  return { db, sqlite }
}

test('another device reuses its account cache without another provider request, and expired rows refresh', async (t) => {
  const { db, sqlite } = database(t)
  const sent = []
  t.mock.method(globalThis, 'fetch', async (url) => {
    sent.push(new URL(url).searchParams.get('langpair'))
    return Response.json({
      responseStatus: '200',
      responseData: { translatedText: ' &quot;love&quot; &amp; joy ' },
    })
  })
  const first = await lookup(db, 'owner', 'dragoste', false)
  assert.equal(first.answer, '"love" & joy')
  assert.deepEqual({ ...(await lookup(db, 'owner', ' Dragoste ', false)) }, first)
  assert.deepEqual(sent, ['ro|en'])
  await lookup(db, 'another', 'dragoste', false)
  await lookup(db, 'owner', 'dragoste', true)
  assert.deepEqual(sent, ['ro|en', 'ro|en', 'en|ro'])
  sqlite.exec("UPDATE translations SET expires=0 WHERE owner='owner'")
  await lookup(db, 'owner', 'dragoste', false)
  assert.equal(sent.length, 4)
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM translations').get().n, 2)
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM records').get().n, 0)
})

test('provider failures and quota errors never enter the account cache', async (t) => {
  const { db, sqlite } = database(t)
  const responses = [
    new Response('', { status: 429 }),
    Response.json({ quotaFinished: true }),
    Response.json({
      responseStatus: 200,
      responseData: { translatedText: 'QUERY LENGTH LIMIT EXCEEDED' },
    }),
    Response.json({ responseStatus: 200, responseData: { translatedText: '   ' } }),
  ]
  t.mock.method(globalThis, 'fetch', async () => responses.shift())
  for (let i = 0; i < 4; i++)
    await assert.rejects(
      lookup(db, 'test', 'retry', false),
      i < 2 ? { message: quotaError } : Error,
    )
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM translations').get().n, 0)
})

test('denied browser locks fall back once and a failed lookup inside a lock is not retried', async (t) => {
  const descriptor = Object.getOwnPropertyDescriptor(navigator, 'locks')
  t.after(() =>
    descriptor ? Object.defineProperty(navigator, 'locks', descriptor) : delete navigator.locks,
  )
  let calls = 0
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: {
      request: async () => {
        throw Error('Storage disabled')
      },
    },
  })
  const cache = translationCache('restricted', async () => {
    if (++calls > 1) throw Error('provider failure')
    return value('success')
  })
  assert.equal(await cache.get('primul'), 'success')
  navigator.locks.request = (key, run) => run()
  await assert.rejects(cache.get('următorul'), /provider failure/)
  assert.equal(calls, 2)
})

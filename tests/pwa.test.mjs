import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { waiting, travelKey } from '../app/offline-queue.ts'

const asset = path => readFileSync(new URL('../public/' + path, import.meta.url))
const origin = 'https://noxi.test'

test('manifest launches the reader site and each advertised icon is the correct size', () => {
  const manifest = JSON.parse(asset('manifest.webmanifest'))
  for (const key of ['scope', 'id', 'start_url']) assert.equal(manifest[key], '/')
  assert.equal(manifest.display, 'standalone')
  assert.ok(manifest.icons.some(icon => icon.purpose === 'maskable'))
  for (const icon of [...manifest.icons, { src: '/apple.png', sizes: '180x180' }]) {
    const data = asset(icon.src.slice(1))
    assert.equal(icon.sizes, data.readUInt32BE(16) + 'x' + data.readUInt32BE(20))
  }
})

function worker(badHTML = false) {
  const events = {}, cached = new Map(), removed = []
  const self = { location: { origin }, addEventListener: (key, fn) => { events[key] = fn }, clients: { claim() {} } }
  const caches = {
    keys: async () => ['other', 'noxi-shell-v0', 'noxi-shell-v2'],
    delete: key => removed.push(key),
    open: async () => ({
      put: (url, res) => cached.set(url, res),
      match: url => cached.get(url)?.clone(),
    }),
  }
  const fetch = async req => {
    if (typeof req !== 'string') {
      if (!req.status) throw Error('network down')
      return new Response('Live', { status: req.status })
    }
    const filename = new URL(req).pathname.slice(1)
    const type = { html: 'text/html', css: 'text/css', js: 'application/javascript', svg: 'image/svg+xml' }[filename.split('.').pop()]
    return new Response(badHTML ? 'Sign in' : asset(filename), { headers: { 'content-type': type } })
  }
  runInNewContext(asset('sw.js').toString(), { self, caches, fetch, Request, Response, URL })
  const run = (event, path = '/', extra = {}) => {
    let output
    const handle = result => { output = result }
    events[event]({ waitUntil: handle, respondWith: handle, request: {
      method: 'GET', url: new URL(path, origin).href, mode: 'navigate', ...extra,
    } })
    return output
  }
  return { run, cached, removed }
}

test('cache is limited to the four public resources and upgrades leave other caches alone', async () => {
  const { run, cached, removed } = worker()
  await run('install')
  await run('activate')
  assert.deepEqual(removed, ['noxi-shell-v0'])
  assert.deepEqual([...cached.keys()].map(k => new URL(k).pathname).sort(),
    ['/favicon.svg', '/offline-reader.js', '/offline.css', '/offline.html'])
  const html = await (await run('fetch')).text()
  assert.match(html, /id="noxi-shelf"/)
  for (const [, path] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    assert.ok((await run('fetch', path, { mode: 'no-cors' })).ok)
  }
  await assert.rejects(worker(true).run('install'), /Missing Noxi/)
})

test('an HTTP auth failure, external request, query, POST or API call cannot fall back to a private view', async () => {
  const { run } = worker()
  await run('install')
  for (const status of [200, 302, 401, 403, 404, 500]) {
    const res = await run('fetch', '/', { status })
    assert.equal(res.status, status)
    assert.equal(await res.text(), 'Live')
  }
  for (const path of ['/signin-with-chatgpt', '/signout-with-chatgpt', '/callback', '/?code=test', '/api/sync', '/api/books?id=test', 'https://elsewhere.test/'])
    assert.equal(run('fetch', path), undefined)
  assert.equal(run('fetch', '/', { mode: 'cors' }), undefined)
  assert.equal(run('fetch', '/', { method: 'POST' }), undefined)
})

test('offline changes respect newer edits, account boundaries and the allowed record types', () => {
  const changes = ['mark:cluj', 'pos:cluj', 'current:id', 'word:test', 'book:cluj', 'activity:2026-03-20:' + crypto.randomUUID()]
  const edited = Object.fromEntries(changes.map(k => [k, { k, data: 'demo', stamp: 10 }]))
  const prior = { 'mark:cluj': { k: 'mark:cluj', data: null, stamp: 11 } }
  assert.notEqual(travelKey('one'), travelKey('two'))
  assert.deepEqual(waiting('one', prior, JSON.stringify(edited)).map(r => r.k), [changes[1], changes[2], changes[5]])
  assert.deepEqual(waiting('two', {}, null), [])
})

const settle = () => new Promise(resolve => setImmediate(resolve))

// Minimal DOM and IndexedDB interfaces for a cold, disconnected launch.
// Never load a third-party document or call a real translation provider.
async function launch(owner = 'reader', include = true) {
  const events = {}, fields = {}, local = new Map(), calls = []
  let current = '/', reloads = 0
  class Element {
    dataset = {}
    classList = { add() {}, remove() {} }
    style = { setProperty() {} }
    children = []
    offsetHeight = 75
    append(...children) { this.children.push(...children) }
    replaceChildren() { this.children = [] }
    focus() {}
    setAttribute(k,v) { this[k] = v }
    getBoundingClientRect() { return { top: 125, bottom: 150 } }
    querySelectorAll() { return this.children.flatMap(n => n.children || []).filter(n => n.dataset?.at != null) }
  }
  const document = {
    documentElement: new Element(),
    querySelector(key) {
      if (key.startsWith('[data-at=')) return fields['#prose'].querySelectorAll().find(node => node.dataset.at === key.split('"')[1])
      return fields[key] ||= new Element()
    },
    createElement() { return new Element() },
    addEventListener(k, fn) { events[k] = fn },
  }
  const localStorage = { getItem: k => local.get(k) || null, setItem: (k, v) => local.set(k, v) }
  localStorage.setItem('noxi-offline-owner-v1', owner)
  const data = {
    profile: include && { owner: 'reader', books: [{ id: 'cluj', title: 'Carte' }], progress: {}, meanings: { 'word:cafea': 'coffee' }, style: {} },
    'text:cluj': ['Prima pagină.', 'O cafea.\n\nLa Cluj.'],
  }
  const request = result => {
    const req = { result }
    queueMicrotask(() => req.onsuccess())
    return req
  }
  const indexedDB = { open: () => request({ transaction: () => ({ objectStore: () => ({ get: k => request(data[k]) }) }) }) }
  const navigator = { onLine: false }
  runInNewContext(asset('offline-reader.js').toString(), {
    crypto, localStorage, indexedDB, document, navigator, AbortSignal,
    getComputedStyle: node => ({ fontSize: node === fields['#prose'] ? '21px' : '16px' }),
    location: { pathname: '/', reload: () => { reloads++ } },
    history: { replaceState: (a, b, path) => { current = path } },
    window: { addEventListener: document.addEventListener, scrollY: 0, scrollTo() {} },
    requestAnimationFrame: fn => fn(), setInterval() {}, clearTimeout, setTimeout,
    fetch: async (url, options) => { calls.push([url, options]); return Response.json([]) },
  })
  await settle()
  return { events, fields, local, calls, navigator, path: () => current, reloads: () => reloads }
}

test('offline launch, pagination, word lookup, exact bookmark, resume and automatic reconnection', async () => {
  const { fields, events, calls, local, navigator, path, reloads } = await launch()
  const card = () => fields['#list'].children[0]
  await card().children[1].onclick()
  fields['#next'].onclick()
  const words = fields['#prose'].querySelectorAll()
  assert.deepEqual(words.map(w => w.dataset.at), ['0', '2', '10', '13'])
  words[1].onclick()
  assert.equal(fields['#answer'].textContent, 'cafea · coffee')
  fields['#more'].onclick()
  fields['#mark'].onclick()
  const saved = JSON.parse(local.get(travelKey('reader')))
  assert.equal(saved['prefs:reader:size'].data, 22)
  assert.equal(saved['mark:cluj'].data.page, 1)
  assert.equal(saved['mark:cluj'].data.at, 2)
  assert.equal(saved['pos:cluj'].data.at, 2)
  assert.equal(saved['current:id'].data, 'cluj')
  fields['#back'].onclick()
  assert.equal(card().children[2].textContent, 'Bookmark · Page 2')
  await card().children[2].onclick()
  assert.equal(fields['#page'].textContent.startsWith('Page 2'), true)
  assert.equal(calls.length, 0)
  navigator.onLine = true
  await events.online()
  assert.equal(calls[0][1].headers['x-noxi-account'], 'reader')
  assert.equal(path(), '/#reader')
  assert.equal(reloads(), 1)
})

test('offline shelf is empty on a different account, missing storage or a sign-out in another tab', async () => {
  for (const { fields } of [await launch('other'), await launch('reader', false)])
    assert.equal(fields['#list'].children.length, 0)
  const { fields, local, events } = await launch()
  const key = 'noxi-offline-owner-v1'
  local.set(key, 'someone else')
  events.storage({ key })
  assert.equal(fields['#list'].children.length, 0)
})

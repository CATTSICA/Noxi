import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { offlineCopy } from '../app/offline.ts'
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
    keys: async () => ['other', 'noxi-shell-v0', 'noxi-shell-v2', 'noxi-shell-v3', 'noxi-shell-v4', 'noxi-shell-v5', 'noxi-shell-v6'],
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

test('cache is limited to the five public resources and upgrades leave other caches alone', async () => {
  const { run, cached, removed } = worker()
  await run('install')
  await run('activate')
  assert.deepEqual(removed, ['noxi-shell-v0', 'noxi-shell-v2', 'noxi-shell-v3', 'noxi-shell-v4', 'noxi-shell-v5'])
  assert.deepEqual([...cached.keys()].map(k => new URL(k).pathname).sort(),
    ['/favicon.svg', '/offline-reader.js', '/offline.css', '/offline.html', '/reader-touch.js'])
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
async function launch(owner = 'reader', include = true, contents) {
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
    profile: include && { owner: 'reader', books: [{ id: 'cluj', title: 'Carte', contents }], progress: {}, meanings: { 'word:cafea': 'coffee' }, style: {} },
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
  assert.equal(fields.footer.hidden, false)
  events['noxi:blank-tap']()
  assert.equal(fields.footer.hidden, true)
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

test('download maps nested chapters to the same pages as the reader, even after long paragraphs', () => {
  const part = 'Prima zi\n' + 'cafea '.repeat(790)
  const { entry, pages } = offlineCopy({ id: 'abc', title: 'Early', chapters: [
    { title: 'Prima zi', at: 0, depth: 0 },
    { title: 'Seară', at: part.length, depth: 1 },
  ] }, part + 'Seară\nBună seara.')
  assert.equal(pages.length, 3)
  assert.deepEqual(entry.contents, [{ title: 'Prima zi', page: 0 }, { title: 'Seară', page: 2 }])
  assert.ok(pages[entry.contents[1].page].startsWith('Seară'))
})

test('offline chapters, page jumps and swipes all persist a valid page and never fetch', async () => {
  const { fields,events,local,calls } = await launch('reader', true, [{ page: 1, title: 'La Cluj' }])
  await fields['#list'].children[0].children[1].onclick()
  assert.equal(fields['#contents'].hidden, false)
  assert.equal(fields['#chapters'].children[1].textContent, 'La Cluj')
  const page = () => JSON.parse(local.get(travelKey('reader')))['pos:cluj'].data.page
  fields['#chapters'].onchange({target:{ value: '1' }})
  assert.equal(page(), 1)
  assert.equal(fields['#progress'].value, 2)
  assert.equal(fields['#progress'].max, 2)
  fields['#number'].value = 1
  fields['#jump'].onsubmit({preventDefault(){}})
  assert.equal(page(), 0)
  assert.equal(fields['#chapters'].value, '0')
  for (const [step, expected] of [[-1,0],[1,1],[1,1],[-1,0]]) {
    events['noxi:turn']({ target: fields['#prose'], detail: step })
    assert.equal(page(), expected)
  }
  assert.equal(calls.length, 0)
})

function gestures() {
  const listeners = {}, turns = []
  const area = { dataset:{ pageSwipe:'0' }, clientWidth:360, isConnected:true,
    dispatchEvent: event => turns.push(event.detail) }
  const document = { addEventListener(name, fn) { listeners[name] = fn }, querySelector() { return null } }
  const window = { innerWidth:390, scrollY:0, getSelection:()=>({isCollapsed:true}) }
  class CustomEvent { constructor(name, options) { assert.equal(name,'noxi:turn'); this.detail = options.detail } }
  runInNewContext(asset('reader-touch.js').toString(), { window, document, CustomEvent })
  const touch = (x,y) => ({clientX:x,clientY:y,identifier:1})
  const start = (x=180,y=160) => listeners.touchstart({ timeStamp:0, touches:[touch(x,y)],
    target:{closest:s=>s==='[data-page-swipe]' ? area : null} })
  const move = (...touches) => listeners.touchmove({ touches })
  function end(x,y=160,timeStamp=250) {
    let prevented = false
    listeners.touchend({timeStamp,touches:[],changedTouches:[touch(x,y)],cancelable:true,preventDefault(){prevented=true}})
    return prevented
  }
  return { start, move, end, touch, turns, window, area, cancel:listeners.touchcancel }
}

test('a deliberate swipe dispatches exactly one turn and suppresses accidental word taps', () => {
  const {start,end,turns} = gestures()
  start()
  assert.equal(end(80),true)
  end(70)
  start()
  assert.equal(end(305),true)
  assert.deepEqual(turns,[1,-1])
})

test('taps, scrolls, selection, zoom, slow presses, browser edges and interruptions cannot turn pages', () => {
  const {start,end,move,touch,turns,window,area,cancel} = gestures()
  start(); assert.equal(end(178),false)
  start(); end(40,310)
  start(); move(touch(179,200)); end(60)
  start(); move(touch(111,160),touch(240,190)); end(40)
  start(); end(35,160,1100)
  start(12); end(165)
  start(382); end(200)
  start(); cancel(); end(50)
  start(); window.scrollY=99; end(30)
  start(); area.dataset.pageSwipe='1'; end(35)
  start(); window.getSelection=()=>({isCollapsed:false}); end(60)
  assert.deepEqual(turns,[])
})

test('only completed blank taps dismiss a lookup, preserving controls, words, scrolling and selection', () => {
  const events = {}, received = []
  const document = {
    addEventListener(name, fn) { events[name] = fn },
    dispatchEvent(e) { received.push(e.type) },
    querySelector() { return null },
  }
  const window = { scrollY: 0, getSelection: () => ({isCollapsed:true}) }
  class CustomEvent { constructor(type) { this.type = type } }
  runInNewContext(asset('reader-touch.js').toString(), { window, document, CustomEvent })
  const event = (selector, extra) => ({
    target: {closest: selectors => selectors.split(',').includes(selector)},
    button: 0, isPrimary: true, pointerId: 1, clientX: 45, clientY: 65, timeStamp: 10, ...extra,
  })
  const down = (selector, extra) => events.pointerdown(event(selector, extra))
  const up = (selector, extra) => events.pointerup(event(selector, extra))
  down('p'); up('p', {clientY: 68})
  down('main'); up('main')
  for (const selector of ['.side','button','[role="button"]','[data-at]','footer','input','.toolbar']) {
    down(selector); up(selector)
    down(selector); up('p')
    down('p'); up(selector)
  }
  down('p'); events.pointercancel(); up('p')
  down('p'); up('p', {clientX: 120})
  down('p'); up('p', {timeStamp: 900})
  down('p'); down('p', {isPrimary:false}); up('p')
  down('p'); window.scrollY = 30; up('p')
  down('p'); window.getSelection = () => ({isCollapsed:false}); up('p')
  assert.deepEqual(received,['noxi:blank-tap','noxi:blank-tap'])
})

test('marking a download fully read and undoing sync independently of page and bookmark', async () => {
  const { fields, local, calls } = await launch()
  const card = () => fields['#list'].children[0]
  const edits = () => JSON.parse(local.get(travelKey('reader')))
  await card().children[1].onclick()
  fields['#next'].onclick()
  fields['#mark'].onclick()
  const before = edits()
  fields['#finish'].onclick()
  assert.equal(fields['#finish']['aria-pressed'], 'true')
  assert.deepEqual(edits()['pos:cluj'], before['pos:cluj'])
  assert.deepEqual(edits()['mark:cluj'], before['mark:cluj'])
  const done = edits()['finished:cluj']
  assert.equal(done.data,true)
  assert.ok(waiting('reader',{},local.get(travelKey('reader'))).some(r => r.k === done.k && r.data === true))
  fields['#back'].onclick()
  assert.match(card().children[1].textContent,/Fully read/)
  await card().children[1].onclick()
  assert.equal(fields['#progress'].value,2)
  assert.equal(fields['#finish']['aria-pressed'], 'true')
  fields['#finish'].onclick()
  assert.equal(fields['#finish']['aria-pressed'], 'false')
  assert.ok(waiting('reader',{[done.k]:done},local.get(travelKey('reader'))).some(r => r.k === done.k && r.data === null))
  assert.equal(calls.length,0)
})

test('offline completion only accepts a valid book and true or null and respects a newer edit', () => {
  const k = 'finished:' + crypto.randomUUID()
  const change = (data, key = k) => JSON.stringify({[key]: {k:key,data,stamp:12}})
  assert.equal(waiting('reader',{},change(true)).length,1)
  assert.equal(waiting('reader',{},change(null)).length,1)
  assert.equal(waiting('reader',{},change('yes')).length,0)
  assert.equal(waiting('reader',{},change(true,'finished:other')).length,0)
  assert.equal(waiting('reader',{[k]:{k,data:null,stamp:13}},change(true)).length,0)
})

test('offline scroll mode connects pages, preserves local offsets and syncs a boolean preference', async () => {
  const { fields, calls, local } = await launch()
  await fields['#list'].children[0].children[1].onclick()
  fields['#flow'].value = 'continuous'
  fields['#flow'].onchange({target:fields['#flow']})
  const words = fields['#prose'].querySelectorAll()
  assert.equal(words.length,6)
  assert.equal(fields['#next'].hidden,true)
  assert.equal(fields['#prose'].dataset.pageSwipe,undefined)
  words[3].onclick()
  fields['#mark'].onclick()
  const raw = local.get(travelKey('reader'))
  assert.equal(JSON.parse(raw)['mark:cluj'].data.page,1)
  assert.equal(JSON.parse(raw)['mark:cluj'].data.at,2)
  assert.equal(waiting('reader',{},raw).find(r=>r.k==='prefs:reader:continuous').data,true)
  fields['#flow'].value = 'pages'
  fields['#flow'].onchange({target:fields['#flow']})
  assert.equal(fields['#prose'].querySelectorAll().length,4)
  assert.equal(calls.length,0)
})

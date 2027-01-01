import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { due, isTime, localClock, validZone } from '../app/reminder-time.ts'
import { runReminderCheck, schedulerActive, checkReminders, configure, settings, studied } from '../app/api/reminders/service.ts'
import { signingKeys, pushAddress } from '../app/api/reminders/push.ts'
import { enable, disable } from '../app/reminder-client.ts'

const endpoint = 'https://web.push.apple.com/Qfake-device_token'
const device = crypto.randomUUID()
const zone = 'Europe/Bucharest'
const now = Date.parse('2026-12-31T18:00:00Z')
const config = { device, endpoint, time: '20:00', zone, action: 'enable' }
function system(t) {
  const sql = new DatabaseSync(':memory:')
  for (const migration of ['0000_lonely_catseye','0001_small_ultimo','0002_streak_reminders','0003_reminder_scheduler'])
    sql.exec(readFileSync(new URL('../drizzle/' + migration + '.sql', import.meta.url), 'utf8'))
  const db = { prepare(statement) {
    const cmd = sql.prepare(statement)
    const bound = (...params) => ({
      first: () => cmd.get(...params) || null, all: () => ({ results: cmd.all(...params) }),
      run: () => ({ meta: cmd.run(...params) }),
    })
    return { bind: bound, ...bound() }
  } }
  const bucket = {
    objects: new Map(),
    get(k) { return this.objects.has(k) ? { json: () => JSON.parse(this.objects.get(k)) } : null },
    put(k,v,options) {
      assert.equal(options.onlyIf.get('if-none-match'), '*')
      if (this.objects.has(k)) return null
      this.objects.set(k,v)
      return {}
    },
  }
  const insert = (k,data,owner='Elsie') => sql.prepare('INSERT OR REPLACE INTO records(owner,k,data,stamp) VALUES(?,?,?,?)')
    .run(owner,k,JSON.stringify(data),now)
  const calls = []
  const mock = { status: 201 }
  const before = globalThis.fetch
  globalThis.fetch = async (url,options) => {
    calls.push({ url, options })
    if (!mock.status) throw Error('timeout')
    return new Response(null, { status: mock.status })
  }
  t.after(() => { globalThis.fetch = before; sql.close() })
  const run = (at = now) => checkReminders(db,bucket,at)
  return { db,bucket,calls,insert,run,mock }
}

test('wall clock follows local day boundaries, daylight saving, repeat hour and cutoff', () => {
  assert.equal(isTime('24:00'), false)
  assert.equal(isTime('09:59'), true)
  assert.equal(validZone('Unknown/Zone'), false)
  assert.equal(due('20:00', zone, '', now - 1), null)
  assert.equal(due('20:00', zone, '', now).date, '2026-12-31')
  assert.equal(due('20:00', zone, '', now + 45 * 60000), null)
  assert.equal(due('23:59', zone, '', Date.parse('2026-12-31T21:59:55Z')).ttl, 5)
  assert.equal(due('23:59', zone, '', Date.parse('2026-12-31T22:00:00Z')), null)
  assert.equal(localClock(zone,Date.parse('2026-06-20T17:00:00Z')).minutes, 1200)
  assert.equal(due('01:30','America/New_York','2026-11-01',Date.parse('2026-11-01T06:30:00Z')), null)
})

test('only approved HTTPS push addresses, times and device IDs are accepted', async t => {
  const { db } = system(t)
  for (const url of ['http://web.push.apple.com/Q0123456789','https://unrelated.test/Q000000000',
    'https://web.push.apple.com.bad.test/Q000000000','https://a@web.push.apple.com/Q000000000',
    'https://web.push.apple.com:8080/Q000000000','https://fcm.googleapis.com/not-push'])
    assert.equal(pushAddress(url), null)
  assert.ok(pushAddress('https://fcm.googleapis.com/fcm/send/abc:def-ghi'))
  assert.ok(pushAddress('https://updates.push.services.mozilla.com/wpush/v2/a-b_c'))
  for (const invalid of [{ device: '' },{ zone: '???' },{ time: '30:00' },{ endpoint: 'no' }])
    assert.equal(await configure(db,'Elsie',{...config,...invalid}), false)
  assert.equal(await configure(db,'Elsie',config), true)
  assert.equal(await configure(db,'Other',config), false)
  assert.equal(await settings(db,'Other',device), null)
  assert.equal(Object.hasOwn(await settings(db,'Elsie',device),'endpoint'),false)
  await configure(db,'Other',{device,action:'disable'})
  assert.equal((await settings(db,'Elsie',device)).time,'20:00')
  await configure(db,'Elsie',{device,action:'disable'})
  assert.equal(await settings(db,'Elsie',device), null)
})

test('a synced day on another device cancels the nudge, including XP, review or offline reading', async t => {
  const { db,calls,insert,run } = system(t)
  await configure(db,'Elsie',config)
  insert('activity:2026-12-31:ipad',{seconds:12,reviews:0})
  insert('xp:carte',{credits:{'2027-01-01':2}})
  insert('activity:2027-01-02:pc:carte',{seconds:0,reviews:1,word:'carte'})
  for (let d=0; d<3; d++) await run(now + d*86400000)
  assert.equal(calls.length,0)
  insert('activity:2027-01-03:test',{seconds:5,reviews:0},'Other')
  await run(now + 3*86400000)
  assert.equal(calls.length,1)
  insert('ignored:carte','carte')
  assert.equal(await studied(db,'Elsie',zone,'2027-01-01'),false)
  assert.equal(await studied(db,'Elsie',zone,'2027-01-02'),false)
  insert('word:vechi',{created:Date.parse('2026-12-31T22:01:00Z'),level:1})
  assert.equal(await studied(db,'Elsie',zone,'2027-01-01'),true)
})

test('overlapping runs, changes of time and multiple first visits use one key and one push that day', async t => {
  const { db,bucket,calls,run } = system(t)
  const [a,b] = await Promise.all([signingKeys(bucket),signingKeys(bucket)])
  assert.equal(a.publicKey,b.publicKey)
  assert.equal(bucket.objects.size,1)
  await configure(db,'Elsie',config)
  await run(now-300000)
  assert.equal(calls.length,0)
  await Promise.all([run(),run()])
  await configure(db,'Elsie',{...config,time:'20:05'})
  await run(now+300000)
  assert.equal(calls.length,1)
  const [{url,options}] = calls
  assert.equal(url,endpoint)
  assert.equal(options.body.length,0)
  assert.equal(options.redirect,'error')
  assert.equal(options.headers.TTL,'900')
  const [head,payload,sig] = options.headers.Authorization.split('t=')[1].split(',')[0].split('.')
  const claims = JSON.parse(Buffer.from(payload,'base64url'))
  assert.equal(claims.aud, 'https://web.push.apple.com')
  assert.ok(claims.exp > Date.now()/1000)
  const publicKey = await crypto.subtle.importKey('raw', Buffer.from(a.publicKey,'base64url'),
    {name:'ECDSA',namedCurve:'P-256'},false,['verify'])
  assert.ok(await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},publicKey,Buffer.from(sig,'base64url'),Buffer.from(head+'.'+payload)))
  await run(now+86400000+300000)
  assert.equal(calls.length,2)
})

test('temporary rejection retries, expired subscriptions disappear and an ambiguous timeout does not duplicate', async t => {
  const { db,calls,run,mock } = system(t)
  await configure(db,'Elsie',config)
  mock.status = 503
  await run()
  assert.equal((await settings(db,'Elsie',device)).failed,2)
  mock.status = 0
  await run(now+300000)
  await run(now+600000)
  assert.equal(calls.length,2)
  mock.status = 410
  await run(now+86400000)
  assert.equal(await settings(db,'Elsie',device),null)
})

test('permission starts on a direct tap, editing reuses it and turning off removes it', async t => {
  const { calls,mock } = system(t)
  mock.status=200
  let prompts=0,stops=0
  const setup={ device, key: new Uint8Array(65),registration:{pushManager:{
    subscribe(options) {
      prompts++
      assert.equal(options.userVisibleOnly,true)
      return Promise.resolve({ endpoint,unsubscribe:async()=>{stops++;return true} })
    },
  }}}
  globalThis.fetch = async (url,options) => {
    calls.push({url,options})
    return Response.json({ok:true})
  }
  const first=enable('Elsie',setup)
  assert.equal(prompts,1)
  const result=await first
  assert.equal(result.config.time,'20:00')
  const edited=await enable('Elsie',result,'19:15')
  assert.equal(prompts,1)
  assert.equal(JSON.parse(calls[1].options.body).time,'19:15')
  assert.equal(calls[1].options.headers['x-noxi-account'],'Elsie')
  await disable('Elsie',edited)
  assert.equal(JSON.parse(calls[2].options.body).action,'disable')
  assert.equal(stops,1)
})

test('service worker shows a visible reminder immediately and opens or focuses Noxi', async () => {
  const events={},shown=[],opened=[]
  let windows=[],focused=false
  const origin='https://noxi.test'
  const self={location:{origin},addEventListener:(k,fn)=>{events[k]=fn},
    registration:{showNotification:(title,details)=>shown.push([title,details])},
    clients:{matchAll:async()=>windows,openWindow:url=>opened.push(url)}}
  runInNewContext(readFileSync(new URL('../public/sw.js',import.meta.url),'utf8'),{self,URL})
  let task
  const event={waitUntil:p=>{task=p},notification:{close(){}}}
  events.push(event)
  assert.equal(shown.length,1)
  assert.equal(shown[0][1].tag,'noxi-study')
  events.notificationclick(event)
  await task
  assert.deepEqual(opened,[origin+'/#home'])
  windows=[{url:origin+'/#reader',focus:()=>{focused=true}}]
  events.notificationclick(event)
  await task
  assert.equal(focused,true)
  assert.equal(opened.length,1)
})

import { readingCalendar } from '../app/reading-calendar.ts'
test('scheduler status requires a recent completed run, even before anyone subscribes', async t => {
  const { db,bucket,calls } = system(t)
  assert.equal(await schedulerActive(db,now), false)
  await runReminderCheck(db,bucket,'worker',now)
  assert.equal(await schedulerActive(db,now + 60000), true)
  assert.equal(await schedulerActive(db,now + 15*60000), false)
  await runReminderCheck(db,bucket,'tick',now + 16*60000)
  assert.equal(await schedulerActive(db,now + 17*60000), true)
  assert.equal(calls.length, 0)
  assert.equal(bucket.objects.size, 0)
})
test('calendar uses local time, rolls into next year, and excludes session URLs', () => {
  const url = 'https://reader.example/book?secret=hidden'
  const file = readingCalendar('20:00',url,new Date(2026,11,31,20,1))
  assert.ok(file.includes('DTSTART:20270101T200000\r\n'))
  assert.ok(file.includes('RRULE:FREQ=DAILY\r\n'))
  assert.ok(file.includes('TRIGGER:PT0S\r\n'))
  assert.ok(file.endsWith('END:VCALENDAR\r\n'))
  assert.ok(!file.includes('hidden'))
  assert.ok(readingCalendar('20:00',url,new Date(2026,11,31,19,0)).includes('DTSTART:20261231T200000'))
  assert.throws(() => readingCalendar('25:59',url))
})

test('unavailable server storage gives calendar guidance without asking to subscribe', async t => {
  const { prepareReminders, ReminderUnavailable } = await import('../app/reminder-client.ts')
  const browser = Object.getOwnPropertyDescriptor(globalThis,'navigator')
  const storage = Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  const original = globalThis.fetch
  t.after(() => {
    globalThis.fetch = original
    if (browser) Object.defineProperty(globalThis,'navigator',browser)
    else delete globalThis.navigator
    if (storage) Object.defineProperty(globalThis,'localStorage',storage)
    else delete globalThis.localStorage
  })
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{ getItem:()=>null,setItem(){} }})
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{serviceWorker:{
    ready: Promise.resolve({pushManager:{ getSubscription:async()=>null }}),
  }}})
  globalThis.fetch = async () => new Response(null,{status:503})
  await assert.rejects(prepareReminders('reader'), error => error instanceof ReminderUnavailable && /calendar/.test(error.message))
})

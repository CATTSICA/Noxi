import type { Store } from '../../model'
import { statsFor } from '../../progress'
import { due, localClock, validZone, isTime } from '../../reminder-time'
import { signingKeys, sendPush, pushAddress } from './push'

type Device = {
  owner: string; device: string; endpoint: string; time: string; zone: string
  sent: string; checked: number; failed: number
}
export function deviceID(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value)
}

export async function settings(db: D1Database, owner: string, device: string) {
  // Never send the endpoint, another device's settings, or the signing key.
  return db.prepare('SELECT time,zone,checked,failed FROM reminder_devices WHERE owner=? AND device=?')
    .bind(owner, device).first<Pick<Device, 'time' | 'zone' | 'checked' | 'failed'>>()
}
export async function configure(db: D1Database, owner: string, data: Record<string, unknown>) {
  const { device, time, zone, endpoint, action } = data
  if (!deviceID(device)) return false
  if (action === 'disable') {
    await db.prepare('DELETE FROM reminder_devices WHERE owner=? AND device=?').bind(owner, device).run()
    return true
  }
  if (action !== 'enable' || !isTime(time) || !validZone(zone)) return false
  const url = pushAddress(endpoint)
  if (!url) return false
  // Re-saving a different time for this device must not clear today's send.
  const result = await db.prepare(`INSERT INTO reminder_devices
    (owner,device,endpoint,time,zone,sent,checked,failed) VALUES (?,?,?,?,?,'',0,0)
    ON CONFLICT(device) DO UPDATE SET endpoint=excluded.endpoint,time=excluded.time,
      zone=excluded.zone,failed=0 WHERE owner=excluded.owner`)
    .bind(owner, device, url.href, time, zone).run()
  return result.meta.changes === 1
}

export async function studied(db: D1Database, owner: string, zone: string, date: string) {
  // Use the same rule as Statistics, including ignored cards, legacy XP and
  // reading sessions. Only load a projection of the records relevant to streaks.
  const { results } = await db.prepare(`SELECT k,
      CASE WHEN k LIKE 'word:%' THEN json_object('created',json_extract(data,'$.created'),
        'level',json_extract(data,'$.level'),'reviews',json_extract(data,'$.reviews'))
      ELSE data END AS data FROM records WHERE owner=? AND data <> 'null'
      AND (k LIKE 'activity:%' OR k LIKE 'ignored:%' OR k LIKE 'xp:%' OR k LIKE 'word:%')`)
    .bind(owner).all<{ k: string; data: string }>()
  const store = Object.fromEntries(results.map(row => [row.k, JSON.parse(row.data)])) as Store
  return statsFor(store, timestamp => localClock(zone, timestamp).date).days.has(date)
}

export async function checkReminders(db: D1Database, bucket: R2Bucket, now = Date.now()) {
  const { results } = await db.prepare('SELECT * FROM reminder_devices ORDER BY checked,device').all<Device>()
  if (!results.length) return
  await db.prepare('UPDATE reminder_devices SET checked=?').bind(now).run()
  let keys: Awaited<ReturnType<typeof signingKeys>> | undefined
  for (const row of results) {
    const { owner, device, endpoint, time, zone, sent } = row
    const slot = due(time, zone, sent, now)
    if (!slot) continue
    let claimed = false
    try {
      if (await studied(db, owner, zone, slot.date)) {
        // Finish the local day without a notification. Avoid re-reading the
        // full activity history every minute of the catch-up window.
        await db.prepare(`UPDATE reminder_devices SET sent=?,failed=0
          WHERE owner=? AND device=? AND zone=? AND time=? AND sent=?`)
          .bind(slot.date, owner, device, zone, time, sent).run()
        continue
      }
      keys ??= await signingKeys(bucket)
      // Atomically claim this date. Check for time edits, removal or another
      // invocation winning the race while the activity records were loading.
      const claim = await db.prepare(`UPDATE reminder_devices SET sent=?,failed=0 WHERE
        owner=? AND device=? AND endpoint=? AND time=? AND zone=? AND sent=?`)
        .bind(slot.date, owner, device, endpoint, time, zone, sent).run()
      if (claim.meta.changes !== 1) continue
      claimed = true
      const code = await sendPush(endpoint, keys, slot.ttl)
      if (code === 404 || code === 410) {
        await db.prepare('DELETE FROM reminder_devices WHERE owner=? AND device=? AND endpoint=?')
          .bind(owner, device, endpoint).run()
      } else if (code < 200 || code >= 300) {
        // Only retry a confirmed temporary rejection. An ambiguous timeout
        // may mean the notification has already arrived.
        if (code === 429 || code >= 500) {
          await db.prepare('UPDATE reminder_devices SET sent=? WHERE owner=? AND device=? AND endpoint=? AND sent=?')
            .bind(sent, owner, device, endpoint, slot.date).run()
        }
        throw Error('Delivery rejected')
      }
    } catch {
      await db.prepare('UPDATE reminder_devices SET failed=? WHERE owner=? AND device=? AND endpoint=?')
        .bind(claimed ? 2 : 1, owner, device, endpoint).run()
    }
  }
}

// Record completed checks even on an empty installation. No device or account
// data belongs in this table. Reading settings cannot mark a check successful.
export async function runReminderCheck(db: D1Database, bucket: R2Bucket, source: 'worker' | 'tick', now = Date.now()) {
  await checkReminders(db, bucket, now)
  await db.prepare('INSERT OR REPLACE INTO reminder_scheduler ("trigger",last_run) VALUES (?,?)')
    .bind(source, now).run()
}

export async function schedulerActive(db: D1Database, now = Date.now()) {
  const row = await db.prepare('SELECT MAX(last_run) AS latest FROM reminder_scheduler').first<{ latest: number | null }>()
  return !!row?.latest && row.latest <= now && now - row.latest < 15 * 60000
}

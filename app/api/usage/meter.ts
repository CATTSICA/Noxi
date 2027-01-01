import { counters, fields, utcDate, type MeterEvent, type Outcome } from '../../usage'
import { quotaError, requestTranslation } from '../../translation'
import { lookup } from '../translate/cache'

// Use the existing revision stream. Only the server can write usage: keys.
// One atomic statement increments the row even for concurrent lookups on different devices.
const increment = fields.map((name) =>
  `'${name}', COALESCE(json_extract(previous, '$.${name}'), 0) + ?`,
).join(', ')
// Concurrent responses can reach storage in a different order than their timestamps.
const latest = "MAX(?, COALESCE(json_extract(previous, '$.updated'), 0))"
const statement = `INSERT OR REPLACE INTO records(owner,k,data,stamp)
  SELECT ?, ?, json_object(${increment}, 'updated', ${latest}), ${latest}
  FROM (SELECT (SELECT data FROM records WHERE owner=? AND k=?) AS previous)`

export async function recordUsage(db: D1Database, owner: string, event: MeterEvent, now = Date.now()) {
  const key = 'usage:' + utcDate(now)
  const values = counters(event)
  await db.prepare(statement)
    .bind(owner, key, ...fields.map((field) => values[field]), now, now, owner, key)
    .run()
}

export async function meteredLookup(db: D1Database | undefined, owner: string, q: string, reverse: boolean) {
  let sent = false
  let outcome: Outcome | undefined
  try {
    const result = await lookup(db, owner, q, reverse, (value, backwards) => {
      sent = true
      return requestTranslation(value, backwards)
    })
    outcome = sent ? 'success' : 'cached'
    return result
  } catch (error) {
    if (sent) outcome = (error as Error).message === quotaError ? 'limited' : 'failed'
    throw error
  } finally {
    if (db && outcome) {
      // Counting is best effort. A metrics outage must never cause a duplicate paid call.
      await recordUsage(db, owner, {
        outcome, reverse, characters: Array.from(q).length, browser: false,
      }).catch(() => {})
    }
  }
}

export function browserEvent(value: unknown): MeterEvent | null {
  if (!value || typeof value !== 'object') return null
  const { reverse, outcome, characters } = value as Partial<MeterEvent>
  if (
    typeof reverse !== 'boolean' ||
    (outcome !== 'success' && outcome !== 'failed' && outcome !== 'limited') ||
    typeof characters !== 'number' || !Number.isInteger(characters) || characters < 1 || characters > 500
  ) return null
  return { reverse, outcome, characters, browser: true }
}

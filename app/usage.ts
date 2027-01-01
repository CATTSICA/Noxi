export type Outcome = 'success' | 'failed' | 'limited' | 'cached'
export type MeterEvent = {
  outcome: Outcome
  reverse: boolean
  characters: number
  browser: boolean
}

// These fields are the complete set of counters written to each account's daily row.
export function counters(event: MeterEvent) {
  const request = event.outcome !== 'cached'
  return {
    requests: Number(request),
    characters: request ? event.characters : 0,
    reverse: Number(request && event.reverse),
    browser: Number(request && event.browser),
    failed: Number(event.outcome === 'failed'),
    limited: Number(event.outcome === 'limited'),
    cached: Number(!request),
  }
}
export type Counts = ReturnType<typeof counters>
export const fields = Object.keys(counters({
  outcome: 'success', reverse: false, characters: 0, browser: false,
})) as (keyof Counts)[]
export type DailyUsage = Counts & { updated: number }
export type UsageStore = { [key: `usage:${string}`]: DailyUsage | undefined }

export const utcDate = (time: number) => new Date(time).toISOString().slice(0, 10)
export function usageFor(db: UsageStore, period: 1 | 7 | 30, now = Date.now()) {
  const total: Counts = { requests: 0, characters: 0, reverse: 0, browser: 0, failed: 0, limited: 0, cached: 0 }
  let updated = 0
  const days = Array.from({ length: period }, (_, i) => {
    const date = utcDate(now - i * 86400000)
    const row = db[`usage:${date}`]
    if (row) {
      for (const field of fields) total[field] += row[field]
      updated = Math.max(updated, row.updated)
    }
    return { date, row }
  })
  return { total, updated, days }
}

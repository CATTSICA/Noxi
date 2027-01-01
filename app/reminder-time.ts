export const usualTime = '20:00'
export function isTime(value: unknown): value is string {
  return typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)
}
export function localClock(zone: string, instant: number) {
  const format = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  })
  const p = Object.fromEntries(format.formatToParts(instant).map(x => [x.type, x.value]))
  return { date: p.year + '-' + p.month + '-' + p.day, minutes: Number(p.hour) * 60 + Number(p.minute) }
}
export function validZone(value: unknown): value is string {
  if (typeof value !== 'string' || !value || value.length > 80) return false
  try { localClock(value, Date.now()); return true } catch { return false }
}
export function due(time: string, zone: string, sent: string, now: number) {
  if (!isTime(time)) return null
  const { date, minutes } = localClock(zone, now)
  const offset = minutes - Number(time.slice(0, 2)) * 60 - Number(time.slice(3))
  // A missed run can catch up briefly. Never send yesterday's message.
  if (date === sent || offset < 0 || offset >= 45) return null
  return { date, ttl: Math.min(900, (1440 - minutes) * 60 - new Date(now).getUTCSeconds()) }
}

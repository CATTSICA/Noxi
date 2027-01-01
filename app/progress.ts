import { day, schedule, type Activity, type Vocab, type Store } from './model'

export type Ledger = { best: number; credits: Record<string, number>; lastDue?: number }
export type DayStats = { seconds: number; reviewTime: number; reviews: number; xp: number }
export const emptyDay: DayStats = { seconds: 0, reviewTime: 0, reviews: 0, xp: 0 }
export const points = [0, 10, 7, 4, 2]
export const xpLabel = (xp: number) => xp.toLocaleString('en-GB') + ' XP'
export function levelProgress(total: number) {
  // The first step takes 100 XP. Each subsequent step adds 50.
  let level = 1,
    goal = 100,
    earned = total
  while (earned >= goal) {
    earned -= goal
    goal += 50
    level++
  }
  return { level, goal, earned, remaining: goal - earned, total }
}
export function legacyCredit(v: Vocab, date = day(new Date(v.created))): Ledger {
  // Old accounts have the first save date and current rating, but no rating history.
  return { best: v.level, credits: { [date]: points[v.level] } }
}
export function award(
  previous: Ledger | undefined,
  level: number,
  due: number | null,
  now = Date.now(),
) {
  const eligible =
    !previous || level < previous.best || (due !== null && due <= now && previous.lastDue !== due)
  const earned = eligible ? points[level] : 0
  if (!earned) return { ledger: previous!, earned }
  const today = day(new Date(now))
  const credits = { ...previous?.credits }
  credits[today] = (credits[today] || 0) + earned
  return {
    ledger: {
      best: Math.min(level, previous?.best ?? 5),
      credits,
      lastDue: due ?? previous?.lastDue,
    },
    earned,
  }
}
export function wordLevel(db: Store, normalized: string) {
  if (db[`ignored:${normalized}`]) return null
  return db[`word:${normalized}`]?.level ?? 0
}
export function statsFor(db: Store, legacyDate?: (stamp: number) => string) {
  const days = new Map<string, DayStats>()
  function get(key: string) {
    if (!days.has(key)) days.set(key, { ...emptyDay })
    return days.get(key)!
  }
  let total = 0,
    legacyReviews = 0,
    linkedReviews = 0
  const ignoredReviews = new Map<string, number>()
  const legacyByDay = new Map<string, number>()
  for (const [k, v] of Object.entries(db)) {
    if (k.startsWith('activity:')) {
      const a = v as Activity
      if (a.word && db[`ignored:${a.word}`]) {
        ignoredReviews.set(a.word, (ignoredReviews.get(a.word) || 0) + a.reviews)
        continue
      }
      const date = k.split(':')[1]
      if (a.word) linkedReviews += a.reviews
      else if (a.reviews) {
        legacyReviews += a.reviews
        legacyByDay.set(date, (legacyByDay.get(date) || 0) + a.reviews)
      }
      const stat = get(date)
      stat.seconds += a.seconds || 0
      stat.reviewTime += a.reviewTime || 0
      stat.reviews += a.reviews || 0
      continue
    }
    if (k.startsWith('ignored:')) {
      const key = k.slice(8)
      if (!ignoredReviews.has(key)) ignoredReviews.set(key, 0)
      continue
    }
    if (k.startsWith('xp:') && db[`ignored:${k.slice(3)}`]) continue
    if (k.startsWith('word:') && db[`ignored:${k.slice(5)}`]) continue
    let ledger: Ledger
    if (k.startsWith('xp:')) ledger = v as Ledger
    else if (k.startsWith('word:') && !db[`xp:${k.slice(5)}`]) ledger = legacyCredit(v as Vocab, legacyDate?.((v as Vocab).created))
    else continue
    for (const [date, value] of Object.entries(ledger.credits)) {
      get(date).xp += value
      total += value
    }
  }
  // Older activity only recorded daily totals. Use the card's lifetime count
  // to adjust the overall figure without guessing historical review dates.
  let excluded = 0
  for (const [word, linked] of ignoredReviews)
    excluded += Math.max(0, (db[`word:${word}`]?.reviews || 0) - linked)
  const ambiguous = excluded > 0 && excluded < legacyReviews && legacyByDay.size > 1
  if (excluded && !ambiguous) {
    for (const [date, count] of legacyByDay) {
      const stat = get(date)
      stat.reviews -= Math.min(count, excluded)
      if (!stat.seconds && !stat.reviewTime && !stat.reviews && !stat.xp) days.delete(date)
    }
  }
  const reviews = linkedReviews + Math.max(0, legacyReviews - excluded)
  return { days, reviews, ambiguous, ...levelProgress(total) }
}
// No repeated credit for editing a translation or saving a rating twice.
// A manual change starts at the appropriate interval, but cannot create
// a second immediately due card by switching back and forth between levels.
export function manualRating(value: Vocab, prior?: Vocab, now = Date.now()): Vocab {
  if (prior?.level === value.level)
    return {
      ...value,
      interval: prior.interval,
      due: prior.due,
      reviews: prior.reviews,
      updated: now,
    }
  const fresh = schedule({ ...value, interval: 0 }, value.level, now)
  return {
    ...fresh,
    reviews: prior?.reviews ?? 0,
    due: !prior && value.level === 4 ? 0 : fresh.due,
  }
}
export function gradeCard(v: Vocab, level: number, now = Date.now()): Vocab {
  if (v.due <= now) return schedule(v, level, now)
  // Voluntary practice must not stretch a scheduled interval early.
  const rated = manualRating({ ...v, level }, v, now)
  return { ...rated, reviews: v.reviews + 1 }
}
export function duration(seconds: number) {
  const h = Math.floor(seconds / 3600),
    m = Math.floor((seconds % 3600) / 60),
    s = seconds % 60
  if (h) return h + 'h' + (m ? ' ' + m + 'm' : '')
  if (m) return m + 'm' + (s ? ' ' + s + 's' : '')
  return s + 's'
}
export function dueText(when: number, now = Date.now()) {
  const delta = when - now
  if (delta <= 0) return 'Due now'
  if (delta < 60000) return 'In under a minute'
  if (delta <= 3600000) return 'In ' + Math.ceil(delta / 60000) + ' min'
  if (delta < 86400000 && day(new Date(when)) === day(new Date(now)))
    return (
      'Today at ' +
      new Date(when).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    )
  return new Date(when).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}
export function intervalText(v: Vocab, n: number, now = Date.now()) {
  const { due } = gradeCard(v, n, now)
  const minutes = Math.ceil((due - now) / 60000)
  if (minutes < 60) return Math.max(1, minutes) + ' min'
  if (minutes < 1440) return Math.ceil(minutes / 60) + ' hr'
  const days = Math.round(minutes / 1440)
  return days + (days === 1 ? ' day' : ' days')
}
export function buildGrid(end: Date, monthly: boolean) {
  const y = end.getFullYear(),
    m = end.getMonth()
  const first = new Date(y, m - (monthly ? 0 : 11), 1, 12)
  const last = new Date(y, m + 1, 0, 12)
  const start = new Date(first)
  start.setDate(1 - ((first.getDay() + 6) % 7))
  const slots: (Date | null)[] = []
  const labels: { col: number; text: string }[] = []
  for (let d = new Date(start); d <= last; d.setDate(d.getDate() + 1)) {
    if (d.getDate() === 1)
      labels.push({
        col: Math.floor(slots.length / 7) + 1,
        text: d.toLocaleString('en-GB', { month: 'short' }),
      })
    slots.push(d < first ? null : new Date(d))
  }
  while (slots.length % 7) slots.push(null)
  return { first, last, labels, slots, cols: slots.length / 7 }
}

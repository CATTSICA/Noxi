import { isTime } from './reminder-time'

// Floating dates let the calendar apply the reader's local time and DST.
export function readingCalendar(time: string, origin: string, now = new Date()) {
  if (!isTime(time)) throw Error('Choose a valid time')
  const root = new URL('/', origin)
  if (root.protocol !== 'https:' || root.username || root.password) throw Error('Invalid website')
  const start = new Date(now)
  const [hour, minute] = time.split(':').map(Number)
  start.setHours(hour, minute, 0, 0)
  if (start <= now) start.setDate(start.getDate() + 1)
  const pad = (n: number) => String(n).padStart(2, '0')
  const day = start.getFullYear() + pad(start.getMonth() + 1) + pad(start.getDate())
  const stamp = now.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z'
  const clock = time.replace(':', '') + '00'
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Noxi//Reading reminder//EN',
    'BEGIN:VEVENT', 'UID:daily-' + clock + '@' + root.hostname,
    'DTSTAMP:' + stamp, 'DTSTART:' + day + 'T' + clock, 'DURATION:PT10M',
    'RRULE:FREQ=DAILY', 'TRANSP:TRANSPARENT', 'SUMMARY:Read Romanian with Noxi',
    'URL:' + root.href, 'DESCRIPTION:' + root.href,
    'BEGIN:VALARM', 'TRIGGER:PT0S', 'ACTION:DISPLAY', 'DESCRIPTION:Time to read with Noxi',
    'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n')
}

export function saveCalendar(time: string) {
  const calendar = readingCalendar(time, location.origin)
  const url = URL.createObjectURL(new Blob([calendar], { type: 'text/calendar;charset=utf-8' }))
  const link = document.createElement('a')
  link.download = 'Noxi-daily.ics'
  link.href = url
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

'use client'
import { Count } from './motion'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Star,
  CalendarDays,
  BookOpen,
  Layers,
  Sparkles,
} from 'lucide-react'
import { day, nums, levels } from './model'
import { buildGrid, type DayStats, emptyDay, duration, points, statsFor, xpLabel } from './progress'
type Progress = ReturnType<typeof statsFor>
export function Experience({ progress: p }: { progress: Progress }) {
  return (
    <section className="panel experience" aria-label="Experience">
      <div className="levelSummary">
        <div className="xpStar">
          <Star fill="currentColor" />
          <Sparkles />
        </div>
        <div className="levelInfo">
          <h2>Level <Count value={p.level} /></h2>
          <strong><Count value={p.total} format={xpLabel} enter /> total</strong>
        </div>
        <div className="xpMeter">
          <div className="row spread">
            <strong>
              <Count value={p.remaining} format={xpLabel} /> to level {p.level + 1}
            </strong>
            <span>
              <Count value={p.earned} /> / <Count value={p.goal} format={xpLabel} />
            </span>
          </div>
          <div
            className="progress"
            role="progressbar"
            aria-label="Progress towards next level"
            aria-valuenow={p.earned}
            aria-valuemax={p.goal}
          >
            <i style={{ width: (p.earned * 100) / p.goal + '%' }} />
          </div>
        </div>
      </div>
      <details className="xpHelp">
        <summary>
          How to earn XP <ChevronDown />
        </summary>
        <div>
          {nums.map((n) => (
            <span className={'xpRate l' + n} key={n}>
              <i className="leveldot" />
              {n} · {levels[n]} <b>+{points[n]} XP</b>
            </span>
          ))}
        </div>
        <p>
          Earn points for the first rating of a word or phrase, a new personal best, or a due flashcard.
          Each answer earns points once. Editing a meaning or repeating the same rating early won’t add
          points.
        </p>
        <p>
          Existing entries start with credit for their saved rating. Level 2 takes 100 XP, and every
          level after that takes 50 more than the last.
        </p>
      </details>
    </section>
  )
}

const metrics = ['Study time', 'Cards reviewed', 'XP earned'] as const
const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const measure = (stat: DayStats, i: number) =>
  i === 0 ? stat.seconds + stat.reviewTime : i === 1 ? stat.reviews : stat.xp
const shade = (n: number, i: number) =>
  !n ? 0 : n < [300, 5, 20][i] ? 1 : n < [900, 15, 50][i] ? 2 : n < [1800, 30, 100][i] ? 3 : 4
const legends = [
  ['0 min', 'Under 5 min', '5–14 min', '15–29 min', '30+ min'],
  ['0 cards', '1–4 cards', '5–14 cards', '15–29 cards', '30+ cards'],
  ['0 XP', '1–19 XP', '20–49 XP', '50–99 XP', '100+ XP'],
]
function dateText(date: Date, options: Intl.DateTimeFormatOptions) {
  return date.toLocaleDateString('en-GB', options)
}
function sameMonth(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()
}
function score(n: number, i: number) {
  return i === 0
    ? duration(n)
    : i === 1
      ? n.toLocaleString('en-GB') + ' ' + (n === 1 ? 'card' : 'cards')
      : xpLabel(n)
}
const fullDate = (d: Date) =>
  dateText(d, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
const monthYear = (d: Date, short = false) =>
  dateText(d, { month: short ? 'short' : 'long', year: 'numeric' })
export function ActivityGrid({ days }: { days: Map<string, DayStats> }) {
  const [metric, change] = useState(0),
    [monthly, mode] = useState(false)
  const [today, setToday] = useState(() => new Date())
  const [end, setEnd] = useState(today),
    [selected, select] = useState(today)
  const scroller = useRef<HTMLDivElement>(null)
  const { first, last, labels, slots, cols } = useMemo(() => buildGrid(end, monthly), [end, monthly])
  const selectedStat = days.get(day(selected)) || emptyDay
  const now = day(today)
  const current = sameMonth(end, today)
  const total = slots.reduce(
    (acc, d) => acc + (d ? measure(days.get(day(d)) || emptyDay, metric) : 0),
    0,
  )
  const period = monthly ? monthYear(end) : monthYear(first, true) + ' – ' + monthYear(last, true)
  useEffect(() => {
    const update = () => {
      if (day() === now) return
      const next = new Date()
      if (day(selected) === now) {
        select(next)
        setEnd(next)
      }
      setToday(next)
    }
    window.addEventListener('focus', update)
    const timer = setInterval(update, 30000)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', update)
    }
  }, [now, selected])
  useEffect(() => {
    const box = scroller.current
    if (!box || monthly) return
    box.scrollLeft = box.scrollWidth
    const square = box.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (square && square.offsetLeft < box.scrollLeft)
      box.scrollLeft = Math.max(0, square.offsetLeft - box.clientWidth / 2)
  }, [end, monthly])
  function move(n: number) {
    const next = new Date(end.getFullYear(), end.getMonth() + n * (monthly ? 1 : 12), 1, 12)
    const lastDay = new Date(next.getFullYear(), next.getMonth() + 1, 0, 12)
    setEnd(next)
    select(sameMonth(next, today) ? today : lastDay)
  }
  function focusMonth(m: boolean) {
    if (m === monthly) return
    if (m) setEnd(selected)
    else
      setEnd(
        new Date(
          selected.getFullYear(),
          selected.getFullYear() === today.getFullYear() ? today.getMonth() : 11,
          1,
          12,
        ),
      )
    mode(m)
  }
  const showToday = () => {
    setEnd(new Date())
    select(new Date())
  }
  return (
    <section className="panel activity">
      <div className="heatHead row spread">
        <h2>Activity</h2>
        <div className="heatControls row">
          <label className="dropdown">
            <select
              value={metric}
              onChange={(e) => change(+e.target.value)}
              aria-label="Activity metric"
            >
              {metrics.map((m, i) => (
                <option key={m} value={i}>
                  {m}
                </option>
              ))}
            </select>
            <ChevronDown />
          </label>
          <div className="tabs">
            <button
              className={!monthly ? 'active' : ''}
              aria-pressed={!monthly}
              onClick={() => focusMonth(false)}
            >
              Year
            </button>
            <button
              className={monthly ? 'active' : ''}
              aria-pressed={monthly}
              onClick={() => focusMonth(true)}
            >
              Month
            </button>
          </div>
        </div>
      </div>
      <div className="period row">
        <button
          className="icon"
          aria-label={monthly ? 'Previous month' : 'Previous year'}
          onClick={() => move(-1)}
        >
          <ChevronLeft />
        </button>
        <strong>{period}</strong>
        <button
          className="icon"
          aria-label={monthly ? 'Next month' : 'Next year'}
          disabled={current}
          onClick={() => move(1)}
        >
          <ChevronRight />
        </button>
        {(!current || day(selected) !== now) && (
          <button className="link" onClick={showToday}>
            Today
          </button>
        )}
        <span>
          <Count key={metric} value={total} format={(n) => score(n, metric)} />{' '}
          {monthly ? (current ? 'this month' : 'in ' + monthYear(end)) : 'in 12 months'}
        </span>
      </div>
      <div className={monthly ? 'heatBody oneMonth' : 'heatBody'}>
        <div className="heatCanvas">
          <div ref={scroller} className="heatScroll">
            <div
              className={'heatGrid ' + (monthly ? 'monthGrid' : 'yearGrid')}
              style={{ '--cols': cols } as React.CSSProperties}
            >
              {monthly ? (
                names.map((n) => (
                  <span className="heatLabel" key={n}>
                    {n}
                  </span>
                ))
              ) : (
                <>
                  {labels.map((l) => (
                    <span
                      className="heatLabel"
                      style={{ gridColumn: l.col + 1, gridRow: 1 }}
                      key={l.col}
                    >
                      {l.text}
                    </span>
                  ))}
                  {names.map((n, i) => (
                    <span className="weekday" style={{ gridColumn: 1, gridRow: i + 2 }} key={n}>
                      {i % 2 === 0 ? n : ''}
                    </span>
                  ))}
                </>
              )}
              {slots.map((date, i) => {
                const style = monthly
                  ? undefined
                  : { gridColumn: Math.floor(i / 7) + 2, gridRow: (i % 7) + 2 }
                if (!date) return <span key={i} style={style} />
                const k = day(date),
                  future = k > now,
                  stat = days.get(k) || emptyDay
                const n = measure(stat, metric)
                const description = fullDate(date) + ' · ' + score(n, metric)
                return (
                  <button
                    key={k}
                    className={
                      'daySq tone' +
                      shade(n, metric) +
                      (future ? ' future' : '') +
                      (k === now ? ' today' : '')
                    }
                    style={style}
                    disabled={future}
                    aria-label={description}
                    aria-pressed={!future && day(selected) === k}
                    title={future ? undefined : description}
                    onClick={() => select(date)}
                  >
                    {monthly ? date.getDate() : null}
                  </button>
                )
              })}
            </div>
          </div>
          <div className="heatFooter">
            <small>Highest band · {legends[metric][4]}</small>
            <div className="swatches">
              <span>Less</span>
              {legends[metric].map((label, i) => (
                <i key={i} className={'tone' + i} aria-label={label} title={label} />
              ))}
              <span>More</span>
            </div>
          </div>
        </div>
        <div className="selectedDay" aria-live="polite">
          <strong>
            <CalendarDays />
            {fullDate(selected)}
          </strong>
          <span>
            <BookOpen /> <Count value={selectedStat.seconds} format={duration} /> reading
          </span>
          <span>
            <Layers /> <Count value={selectedStat.reviews} /> {selectedStat.reviews === 1 ? 'card' : 'cards'} ·{' '}
            <Count value={selectedStat.reviewTime} format={duration} /> reviewing
          </span>
          <span>
            <Star /> <Count value={selectedStat.xp} format={xpLabel} />
          </span>
        </div>
      </div>
    </section>
  )
}

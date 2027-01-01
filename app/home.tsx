'use client'
import { BusyMark, Count, Placeholder } from './motion'
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  ArrowRight,
  BookOpen,
  BookMarked,
  Check,
  ChevronRight,
  Clock3,
  Layers,
  Plus,
  RotateCcw,
  Star,
  SlidersHorizontal,
} from 'lucide-react'
import type { Shared } from './noxi'
import { day, dayBefore, type Book, type Position } from './model'
import { dueText, duration, emptyDay, xpLabel } from './progress'
import { homeOrder } from './customise'
import { bookPress } from './touch-actions'
import { readingPreview } from './reading-history'
import { coverSrc } from './book-details'

type Props = Shared & {
  reminderLink?: ReactNode
  appLink?: ReactNode
  customise(): void
  body: string
  recent: { book: Book; pos: Position }[]
  error: boolean
  retry: () => void
}

function Cover({ book }: { book: Book }) {
  const url = book.cover ? coverSrc(book) : book.id === 'cluj' ? '/cluj.webp' : ''
  const [unavailable, setUnavailable] = useState('')
  return url && unavailable !== url ? (
    <img src={url} alt="" onError={() => setUnavailable(url)} />
  ) : (
    <BookOpen aria-hidden="true" />
  )
}

export default function Home({
  book,
  books,
  body,
  recent,
  error,
  retry,
  progress,
  words,
  go,
  open,
  add,
  cloud,
  appLink,
  reminderLink,
  customise,
  quickBook,
}: Props) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const update = () => setNow(Date.now())
    const timer = setInterval(update, 30000)
    window.addEventListener('focus', update)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', update)
    }
  }, [])
  const order = homeOrder(cloud.db['prefs:home'])
  const today = new Date(now)
  const stats = progress.days.get(day(today)) || emptyDay
  const week = Array.from({ length: 7 }, (_, index) => dayBefore(6 - index))
  const due = words.filter((w) => w.due <= now).length
  const next = words.reduce((min, w) => Math.min(min, w.due), Infinity)
  const finished = cloud.db[`finished:${book.id}`] === true
  const saved = recent.find((entry) => entry.book.id === book.id)?.pos
  const preview = useMemo(() => readingPreview(book, body, saved), [book, body, saved])
  const others = recent.filter((entry) => entry.book.id !== book.id).slice(0, 3)
  const list = others.length
    ? others
    : books
        .filter((b) => b.id !== book.id)
        .slice(0, 3)
        .map((book) => ({ book, pos: undefined }))
  const hasCover = book.cover || book.id === 'cluj'
  const panels = {
    feature: (
      <section {...bookPress(book, quickBook)} className="homeFeature" aria-labelledby="featured-book">
        <div className="homeCopy">
          <div className="homeKicker">
            {finished ? <Check /> : <BookOpen />}
            {finished ? 'Fully read' : saved ? 'In progress' : 'Start here'}
          </div>
          <h2 id="featured-book" lang="ro">
            {book.title}
          </h2>
          {book.author && <p className="homeAuthor">{book.author}</p>}
          {error ? (
            <p role="alert">This text couldn’t load. Your reading position is saved separately.</p>
          ) : body ? (
            <>
              {preview.chapter && preview.chapter !== book.title && (
                <div className="homeChapter" lang="ro">
                  {preview.chapter}
                </div>
              )}
              <p className="homeQuote" lang="ro">
                {preview.snippet}
              </p>
              <div className="homePageCount row spread">
                <span>
                  {finished ? 'Fully read' : 'Page ' + (preview.page + 1) + ' of ' + preview.total}
                </span>
                {finished ? <span>100%</span> : preview.pos && <span>{preview.percent} through</span>}
              </div>
              {(finished || preview.pos) && (
                <div className="homeTrack" aria-hidden="true">
                  <span style={{ width: finished ? '100%' : preview.percent }} />
                </div>
              )}
            </>
          ) : (
            <p className="homeFinding" role="status">
              <Placeholder label="Finding your place…" lines={3} />
            </p>
          )}
          {error ? (
            <button className="homeContinue" onClick={retry}>
              <RotateCcw /> Try again
            </button>
          ) : (
            <button className="homeContinue" disabled={!body} onClick={() => open(book, preview.pos)}>
              {finished ? 'Open again' : saved ? 'Continue reading' : 'Start reading'}
              {body ? <ArrowRight /> : <BusyMark />}
            </button>
          )}
        </div>
        {hasCover ? (
          <div className="homeCover" aria-hidden="true">
            <Cover book={book} />
          </div>
        ) : (
          <img className="homeNox" src="/nox-reading.svg" alt="" />
        )}
      </section>
    ),
    today: (
      <section className="homeToday homePanel panel" aria-labelledby="home-today">
        <div className="row spread">
          <h2 id="home-today">Today</h2>
          <button className="link" onClick={() => go('Statistics')}>
            Statistics <ChevronRight />
          </button>
        </div>
        <dl>
          <div>
            <dt>
              <Clock3 /> Reading time
            </dt>
            <dd>
              <Count value={stats.seconds} format={duration} />
            </dd>
          </div>
          <div>
            <dt>
              <Layers /> Cards reviewed
            </dt>
            <dd>
              <Count value={stats.reviews} />
            </dd>
          </div>
          <div>
            <dt>
              <Star /> XP earned
            </dt>
            <dd>
              <Count value={stats.xp} format={xpLabel} />
            </dd>
          </div>
        </dl>
        <h3>Last 7 days</h3>
        <ol className="homeWeek">
          {week.map((date) => {
            const key = day(date)
            const active = progress.days.has(key)
            const summary =
              date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }) +
              (active ? ' · Studied' : ' · No activity')
            return (
              <li
                key={key}
                aria-label={summary}
                title={summary}
                aria-current={key === day(today) ? 'date' : undefined}
              >
                <span className={active ? 'studied' : ''}>{active && <Check />}</span>
                {date.toLocaleDateString('en-GB', { weekday: 'short' })}
              </li>
            )
          })}
        </ol>
        {reminderLink}
      </section>
    ),
    shelf: (
      <section className="homeShelf homePanel panel" aria-labelledby="home-shelf">
        <div className="row spread">
          <h2 id="home-shelf">{others.length ? 'Recently read' : 'Your library'}</h2>
          <button className="link" onClick={() => go('Library')}>
            Library <ChevronRight />
          </button>
        </div>
        {list.length ? (
          list.map(({ book: item, pos }) => (
            <button
              {...bookPress(item, quickBook)}
              key={item.id}
              className="homeBook"
              onClick={() => open(item, pos)}
            >
              <span className="homeThumb">
                <Cover book={item} />
              </span>
              <span>
                <strong lang="ro">{item.title}</strong>
                <small>
                  {item.author || item.kind}
                  {cloud.db[`finished:${item.id}`]
                    ? ' · Fully read'
                    : pos && ' · Page ' + (pos.page + 1)}
                </small>
              </span>
              <ChevronRight />
            </button>
          ))
        ) : (
          <div className="homeImport">
            <img src="/nox-reading.svg" alt="" />
            <div>
              <h3>Read something of your own</h3>
              <p>Paste Romanian text, add a web page or import a PDF or EPUB.</p>
              <button className="outline" onClick={add}>
                <Plus /> Import text
              </button>
            </div>
          </div>
        )}
      </section>
    ),
    review: (
      <section className="homeReview homePanel panel" aria-labelledby="home-review">
        <div className="row spread">
          <h2 id="home-review">Flashcards</h2>
          <button className="link" onClick={() => go('Vocabulary')}>
            Vocabulary <ChevronRight />
          </button>
        </div>
        {words.length ? (
          <>
            <div className="homeDue">
              <strong>
                <Count value={due} />
              </strong>{' '}
              {due === 1 ? 'card' : 'cards'} due
            </div>
            <p>
              {due
                ? words.length.toLocaleString('en-GB') +
                  (words.length === 1 ? ' saved entry' : ' saved entries')
                : 'Next review · ' + dueText(next, now)}
            </p>
            <button className="primary" onClick={() => go('Flashcards')}>
              <Layers /> {due ? 'Review flashcards' : 'Practise now'}
            </button>
          </>
        ) : (
          <div className="homeFirstCard">
            <BookMarked />
            <h3>Save your first word</h3>
            <p>
              Tap a Romanian word while reading and rate how well you know it. Noxi will make a flashcard
              for you.
            </p>
          </div>
        )}
      </section>
    ),
  }
  return (
    <div className="homePage">
      <div className="homeIntro row spread">
        <div>
          <time dateTime={day(today)}>
            {today.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}
          </time>
          <h1 lang="ro">Bună, Elsie!</h1>
        </div>
        <button className="homeLevel" onClick={() => go('Statistics')} title="Open statistics">
          <Star fill="currentColor" />
          Level <Count value={progress.level} />
          <span>
            <Count value={progress.total} format={xpLabel} />
          </span>
        </button>
      </div>
      <div
        className="homeGrid"
        data-first={order[0]}
        data-count={order.length}
        data-layout={order.join(' ')}
      >
        {order.map((name) => (
          <Fragment key={name}>{panels[name]}</Fragment>
        ))}
      </div>
      <div className="homeReports homeUtilities">
        {appLink}
        <button className="panel" onClick={customise}>
          <SlidersHorizontal />
          <span>
            Customise Home<small>Dashboard and tab order</small>
          </span>
          <ChevronRight />
        </button>
      </div>
    </div>
  )
}

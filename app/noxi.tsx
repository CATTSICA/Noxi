'use client'
import { BusyMark, Count, LoadingPage, Placeholder, SuccessMark } from './motion'
import { stopAudio } from './pronunciation'
import { AudioPrompt } from './audio-prompt'
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import {
  BookOpen,
  House,
  EyeOff,
  Library,
  Sun,
  Moon,
  Layers,
  ChartNoAxesColumn,
  BookMarked,
  CloudCheck,
  CloudOff,
  Plus,
  ChevronLeft,
  Check,
  X,
  Search,
  Clock3,
  Trash2,
  Settings2,
  Keyboard,
  ChevronDown,
  Layers3,
  PanelTop,
  Languages,
  ListFilter,
  RotateCcw,
  Pencil,
  Star,
  CalendarClock,
} from 'lucide-react'
import { useCloud, type Cloud } from './sync'
import { ReminderLink, ReminderSettings } from './reminders'
import { usePhone, impact } from './haptics'
import { AppLink, AppSettings, usePWA } from './pwa'
import { useIOS } from './ios'
import { starter, story, normalize } from './story'
import {
  levels,
  nums,
  day,
  dayBefore,
  activeWords,
  ignoredWords,
  setTranslationOwner,
  translate,
  type Book as Doc,
  type Vocab,
  type Position,
} from './model'
import Reader from './reader'
import { Personalise } from './personalise'
import { tabOrder } from './customise'
import { PullSync, SwipeWord } from './touch-actions'
import { QuickBook } from './library'
import { PersonalDictionary } from './personal-dictionary'
import { keepSense } from './lexicon'
import { WordInfo } from './word-info'
import { encounterCounts } from './encounters'
import { ExportWords } from './vocab-export'
import { PracticeCard, ModePicker } from './practice'
import { useStudyClock, type Track } from './study-clock'
import { Experience, ActivityGrid } from './activity'
import {
  award,
  legacyCredit,
  manualRating,
  gradeCard,
  dueText,
  intervalText,
  points,
  statsFor,
  duration,
  xpLabel,
  levelProgress,
} from './progress'

import { incomingArticle } from './shortcut'
import Importer from './importer'
import LibraryPage from './library'
import Home from './home'
import { HealthDashboard, UsageDashboard } from './monitoring'
import { readingHistory } from './reading-history'

const nav = [
  ['Home', House],
  ['Library', Library],
  ['Reader', BookOpen],
  ['Vocabulary', BookMarked],
  ['Flashcards', Layers],
  ['Statistics', ChartNoAxesColumn],
] as const
const reports = [
  ['Statistics', 'Study progress'],
  ['Health', 'Data health'],
  ['Usage', 'API usage'],
] as const
type Screen = (typeof nav)[number][0] | (typeof reports)[number][0]
const shortNames: Partial<Record<Screen, string>> = {
  Vocabulary: 'Words',
  Flashcards: 'Cards',
  Statistics: 'Stats',
}
const texts: Record<string, string> = { cluj: story }
const promises: Record<string, Promise<string> | undefined> = {}
function loadText(id: string) {
  if (texts[id]) return Promise.resolve(texts[id])
  return (promises[id] ??= fetch('/api/books?id=' + encodeURIComponent(id))
    .then(async (r) => {
      if (!r.ok || !r.headers.get('content-type')?.includes('text/plain')) throw Error()
      const s = await r.text()
      texts[id] = s
      return s
    })
    .finally(() => {
      delete promises[id]
    }))
}
export function forgetText(id: string) {
  delete texts[id]
}
export function useText(id: string) {
  const [saved, save] = useState({ id, body: texts[id] || '', error: false })
  const [retry, again] = useState(0)
  useEffect(() => {
    let on = true
    loadText(id)
      .then((body) => {
        if (on) save({ id, body, error: false })
      })
      .catch(() => {
        if (on) save({ id, body: '', error: true })
      })
    return () => {
      on = false
    }
  }, [id, retry])
  return {
    body: saved.id === id ? saved.body : '',
    error: saved.id === id && saved.error,
    retry: () => again((n) => n + 1),
  }
}
const pages: Screen[] = [...nav.map(([title]) => title), 'Health', 'Usage']
export function Dialog({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    el.querySelector<HTMLElement>('[data-initial-focus]')?.focus()
    return () => {
      el.close()
    }
  }, [])
  return (
    <dialog
      aria-label={title}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialogbody">
        <div className="row spread">
          <h2>{title}</h2>
          <button className="icon" aria-label="Close dialog" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Flag() {
  return <span className="flag" role="img" aria-label="Romanian flag" />
}
export function SearchBox({
  value,
  set,
  placeholder,
}: {
  value: string
  set: (x: string) => void
  placeholder: string
}) {
  return (
    <label className="search">
      <Search />
      <input
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
      {value && (
        <button className="icon" aria-label="Clear search" onClick={() => set('')}>
          <X />
        </button>
      )}
    </label>
  )
}
export function LevelButtons({
  active,
  change,
  disabled = false,
  dueCard,
  switches = false,
  betterThan = 0,
}: {
  active?: number
  change: (n: number) => void
  disabled?: boolean
  dueCard?: Vocab
  switches?: boolean
  betterThan?: number
}) {
  return (
    <div className="levels">
      {nums.map((n) => {
        const name = 'level l' + n + (active === n ? ' on' : '')
        const contents = <>
          <span className="leveldot" />
          {levels[n]}
          {active === n && <Check size={16} />}
          {dueCard && <span className="interval">{intervalText(dueCard, n)}</span>}
          {n < betterThan && <span className="points">+{points[n]} XP</span>}
          <kbd>{n}</kbd>
        </>
        return switches ? (
          <label key={n} className={name + ' tapChoice'}>
            <input type="checkbox" {...{ switch: '' }} checked={active === n} disabled={disabled}
              aria-label={levels[n]} onChange={() => change(n)} />
            {contents}
          </label>
        ) : (
          <button key={n} className={name} aria-pressed={n === active}
            disabled={disabled} onClick={() => change(n)}>{contents}</button>
        )
      })}
    </div>
  )
}
export function Empty({
  complete = false,
  title,
  children,
  action,
}: {
  title: string
  children: ReactNode
  action?: ReactNode
  complete?: boolean
}) {
  return (
    <div className={'empty panel' + (complete ? ' reviewComplete' : '')}>
      {complete ? (
        <div className="completeArt"><img src="/nox-reading.svg" alt="" /><SuccessMark /></div>
      ) : <img src="/nox-reading.svg" alt="" />}
      <h2>{title}</h2>
      <p>{children}</p>
      {action}
    </div>
  )
}
export function useHotkeys(choose: (n: number) => void, esc?: () => void) {
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (document.querySelector('dialog[open]') || e.metaKey || e.altKey || e.ctrlKey || e.repeat)
        return
      if ((e.target as HTMLElement)?.closest('textarea,input,select,[contenteditable]')) return
      if (/^[1-4]$/.test(e.key)) {
        choose(+e.key)
        e.preventDefault()
      }
      if (e.key === 'Escape') esc?.()
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [choose, esc])
}
export type Shared = {
  switches?: boolean
  ignored: Map<string, string>
  setIgnored: (text: string, value: boolean) => void
  encounters: Map<string, number>
  cloud: Cloud
  book: Doc
  books: Doc[]
  words: Vocab[]
  toast: (s: string, success?: boolean) => void
  quickBook: (book: Doc) => void
  add: () => void
  go: (x: Screen) => void
  open: (book: Doc, pos?: Position) => void
  track: Track
  progress: ReturnType<typeof statsFor>
  rate: (item: Vocab, review?: boolean) => number
}
export default function ReaderApp({ owner }: { owner: string }) {
  useEffect(() => {
    setTranslationOwner(owner)
    return () => setTranslationOwner('')
  }, [owner])
  const cloud = useCloud(owner),
    { ready, db, status, write } = cloud
  const app = usePWA(owner, cloud)
  const phone = usePhone()
  const [customising, customise] = useState(false)
  const [quickId, quick] = useState('')
  const order = tabOrder(db['prefs:tabs']).map(k => nav.find(tab => tab[0] === k)!)
  const [preferences, showPreferences] = useState(false)
  const [appPanel, showAppPanel] = useState(false)
  const [screen, setScreen] = useState<Screen>('Home')
  const [doc, choose] = useState<{ id: string; pos?: Position; launch: number } | null>(null)
  const [article, setArticle] = useState<string>()
  const [importing, showImport] = useState(false),
    [info, showInfo] = useState(false)
  const [folder, setFolder] = useState('*')
  const theme = db['prefs:theme'] || 'light'
  useEffect(() => {
    if (!ready) return
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem('lumi-theme', theme)
    } catch {}
  }, [ready, theme])
  const themeAction = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
  const [message, setMessage] = useState<{ text: string; success: boolean; id: number } | null>(null)
  const notice = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const toast = useCallback((text: string, success = false) => {
    setMessage({ text, success, id: ++notice.current })
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setMessage(null), 3000)
  }, [])
  const books = useMemo(
    () => [
      ...(
        Object.entries(db)
          .filter(([k]) => k.startsWith('book:'))
          .map(([, v]) => v) as Doc[]
      ).sort((a, b) => b.created - a.created),
      starter,
    ],
    [db],
  )
  const words = useMemo(() => activeWords(db), [db])
  const ignored = useMemo(() => ignoredWords(db), [db])
  function setIgnored(text: string, value: boolean) {
    const key = normalize(text)
    if (!key) return
    write(`ignored:${key}`, value ? text : null)
    toast(value ? 'Ignored across all books. Restore in Vocabulary.' : 'Restored across all books.')
  }
  const { featured, recent } = useMemo(() => readingHistory(books, db), [books, db])
  // The Reader tab should still return to a finished book being revisited,
  // even when Home is suggesting a different text.
  const resumeId = doc?.id ?? (screen === 'Reader' ? recent[0]?.book.id : undefined)
  const book = books.find((b) => b.id === resumeId) || featured
  const { body, error, retry } = useText(book.id)
  useEffect(() => {
    if (ready && screen === 'Reader' && doc?.id !== book.id) choose({ id: book.id, launch: 0 })
  }, [ready, screen, doc?.id, book.id])
  const navigate = useCallback((s: Screen) => {
    // A bookmark passed to open() is a one-time destination. Returning via
    // history should use the current reading position, too.
    if (s !== 'Reader') choose(null)
    stopAudio()
    setScreen(s)
    window.scrollTo(0, 0)
  }, [])
  useEffect(() => {
    const hash = () => {
      const url = incomingArticle()
      if (url !== undefined) {
        history.replaceState(null, '', '#library')
        navigate('Library')
        setArticle(url)
        showImport(true)
        return
      }
      const hit = pages.find((p) => p.toLowerCase() === location.hash.slice(1).toLowerCase())
      navigate(hit || 'Home')
    }
    hash()
    window.addEventListener('hashchange', hash)
    return () => window.removeEventListener('hashchange', hash)
  }, [navigate])
  const go = (s: Screen) => {
    navigate(s)
    const hash = '#' + s.toLowerCase()
    if (location.hash !== hash) history.pushState(null, '', hash)
  }
  const open = (b: Doc, pos?: Position) => {
    choose({ id: b.id, pos, launch: Date.now() })
    go('Reader')
  }
  const session = useRef('')
  const track = useCallback<Track>(
    (seconds, reviews, reviewTime = 0, date = day(), word) => {
      if (!session.current) session.current = crypto.randomUUID()
      const k = `activity:${date}:${session.current}${word ? ':' + word : ''}` as const
      const prior = cloud.cache.current[k]
      write(k, {
        word,
        seconds: (prior?.seconds || 0) + seconds,
        reviews: (prior?.reviews || 0) + reviews,
        reviewTime: (prior?.reviewTime || 0) + reviewTime,
      })
    },
    [cloud.cache, write],
  )
  const progress = useMemo(() => statsFor(db), [db])
  function rate(item: Vocab, review = false) {
    const key = normalize(item.text)
    if (cloud.cache.current[`ignored:${key}`]) return 0
    impact(cloud.cache.current['prefs:haptics'] !== false, 'light')
    const previous = cloud.cache.current[`word:${key}`]
    const now = Date.now()
    const value =
      review && previous
        ? gradeCard({ ...previous, en: item.en || previous.en }, item.level, now)
        : manualRating(item, previous, now)
    const prior =
      cloud.cache.current[`xp:${key}`] || (previous ? legacyCredit(previous) : undefined)
    const due = review && previous && previous.due <= now ? previous.due : null
    const { ledger, earned } = award(prior, value.level, due, now)
    if (previous && !review && (previous.en !== value.en || previous.context !== value.context || previous.book !== value.book))
      keepSense(cloud, previous)
    write(`word:${key}`, value)
    if (earned || !cloud.cache.current[`xp:${key}`]) write(`xp:${key}`, ledger)
    if (earned) {
      const lvl = levelProgress(progress.total + earned)
      if (lvl.level > progress.level) toast('Level ' + lvl.level + ' reached!', true)
    }
    return earned
  }
  const encounters = useMemo(() => encounterCounts(db), [db])
  const shared = {
    switches: phone.switches && db['prefs:haptics'] !== false,
    ignored,
    setIgnored,
    encounters,
    cloud,
    book,
    books,
    words,
    toast,
    go,
    quickBook: (b: Doc) => quick(b.id),
    add: () => showImport(true),
    open,
    track,
    progress,
    rate,
  }
  useIOS({
    screen, ready, status, pending: cloud.pending, theme, level: progress.level, xp: progress.total,
  }, (command) => {
    const target = pages.find((item) => item === command)
    if (target) go(target)
    else if (command === 'Sync') cloud.refresh()
    else if (command === 'Import' && ready) showImport(true)
    else if (command === 'Profile') showInfo(true)
    else if (command === 'Settings' && screen === 'Reader')
      document.querySelector<HTMLButtonElement>('.tool.type')?.click()
  })
  const reporting = reports.some(([id]) => id === screen)
  const activeSection = reporting ? 'Statistics' : screen
  useEffect(() => {
    if (screen === 'Health' || screen === 'Usage') cloud.refresh()
  }, [screen, cloud.refresh])
  const quickDoc = books.find(b => b.id === quickId)
  const latest = books.find((b) => b.id === db['current:id'])
  const syncing = status === 'Syncing' || status === 'Saving'
  return (
    <>
      <header className="top">
        <div className="shell topinner">
          <button className="logo" onClick={() => go('Home')} aria-label="Noxi home">
            <img src="/favicon.svg?noxi" alt="" width="43" height="43" />
            Noxi
          </button>
          <nav
            aria-label="Main"
            className={phone.iphone && !app.native ? 'glassTabs' : undefined}
            style={{
              '--tab-count': nav.length,
              '--active-tab': order.findIndex(([name]) => name === activeSection),
            } as CSSProperties}
          >
            {order.map(([name, Icon]) => (
              <button
                className={activeSection === name ? 'active' : ''}
                aria-label={name}
                aria-current={activeSection === name ? 'page' : undefined}
                key={name}
                onClick={() => go(name)}
              >
                <Icon />
                <span className="navFull">{name}</span>
                <span className="navShort">{shortNames[name] || name}</span>
              </button>
            ))}
          </nav>
          <div className="rightTop row">
            <button
              className={'cloud ' + (status === 'Retry sync' ? 'warn' : '')}
              aria-label={status}
              title="Sync with your other devices"
              onClick={cloud.refresh}
            >
              {syncing ? (
                <BusyMark />
              ) : status === 'Synced' ? (
                <CloudCheck />
              ) : (
                <CloudOff />
              )}
              <span>{status}</span>
            </button>
            <button
              className="icon themeButton"
              aria-label={themeAction}
              title={themeAction}
              disabled={!ready}
              onClick={() => write('prefs:theme', theme === 'dark' ? 'light' : 'dark')}
            >
              {theme === 'dark' ? <Sun /> : <Moon />}
            </button>
            <button className="primary import" disabled={!ready} onClick={shared.add}>
              <Plus />
              Import<span> text</span>
            </button>
            <button
              className="avatar"
              onClick={() => showInfo(true)}
              title="Elsie · Account and help"
              aria-label="Account and help"
            >
              ES
            </button>
          </div>
        </div>
      </header>
      <main className="shell">
        {!app.online ? (
          <div className="alert" role="status">
            Offline · {cloud.queueSaved ? 'Changes will sync when you reconnect.' : 'Device storage full. Keep Noxi open until you reconnect.'}{' '}
            {!!app.saved.length && cloud.queueSaved && <button className="link" onClick={() => location.reload()}>Open saved books</button>}
          </div>
        ) : status === 'Retry sync' && (
          <div className="alert" role="alert">
            Your changes haven’t synced yet. Check your connection.{' '}
            <button className="link" onClick={cloud.refresh}>
              Try again
            </button>
            {screen !== 'Health' && (
              <button className="link" onClick={() => go('Health')}>Data health</button>
            )}
          </div>
        )}
        {reporting && (
          <div className="reportLinks" role="group" aria-label="Statistics sections">
            {reports.map(([id, title]) => (
              <button key={id} onClick={() => go(id)} aria-current={screen === id ? 'page' : undefined}>
                {title}
              </button>
            ))}
          </div>
        )}
        {ready && doc && body && screen === 'Reader' && latest && book.id !== latest.id && (
          <div className="alert remote">
            You opened “{latest.title}” on another device.{' '}
            <button className="link" onClick={() => open(latest)}>
              Continue here
            </button>
          </div>
        )}
        {screen === 'Health' ? (
          <HealthDashboard cloud={cloud} owner={owner} />
        ) : screen === 'Usage' ? (
          <UsageDashboard cloud={cloud} />
        ) : !ready || (screen === 'Reader' && doc?.id !== book.id) ? (
          <LoadingPage reader={screen === 'Reader'}>
            {screen === 'Reader' ? 'Opening text…' : 'Opening your library…'}
          </LoadingPage>
        ) : screen === 'Home' ? (
          <Home {...shared} customise={() => customise(true)} body={body} error={error} retry={retry} recent={recent}
            reminderLink={<ReminderLink open={() => showPreferences(true)} studied={progress.days.has(day())} />}
            appLink={<AppLink app={app} open={() => showAppPanel(true)} />} />
        ) : screen === 'Reader' && doc ? (
          error ? (
            <Empty
              title="Couldn’t load this text"
              action={
                <div className="row">
                  <button onClick={() => go('Library')} className="outline">
                    Library
                  </button>
                  <button className="primary" onClick={retry}>
                    Try again
                  </button>
                </div>
              }
            >
              Check your connection and try again.
            </Empty>
          ) : !body ? (
            <LoadingPage reader>Opening text…</LoadingPage>
          ) : (
            <Reader key={book.id + doc.launch} {...shared} app={app} manageOffline={() => showAppPanel(true)} body={body} start={doc.pos} />
          )
        ) : screen === 'Library' ? (
          <LibraryPage {...shared} folder={folder} setFolder={setFolder} />
        ) : screen === 'Vocabulary' ? (
          <Vocabulary {...shared} />
        ) : screen === 'Flashcards' ? (
          <Review {...shared} />
        ) : (
          <Statistics {...shared} />
        )}
      </main>
      {ready && <PullSync cloud={cloud} />}
      {quickDoc && <QuickBook p={shared} book={quickDoc} app={app} close={() => quick('')} />}
      {customising && <Personalise cloud={cloud} close={() => customise(false)} />}
      {ready && importing && (
        <Importer
          key={article ?? 'manual'}
          article={article}
          cloud={cloud}
          books={books}
          folder={screen === 'Library' ? folder : ''}
          close={() => { showImport(false); setArticle(undefined) }}
          done={(b, body) => {
            texts[b.id] = body
            write(`book:${b.id}`, b)
            showImport(false)
            setArticle(undefined)
            open(b)
            toast('Added to your library', true)
          }}
        />
      )}
      {preferences && (
        <Dialog title="Reminders & feedback" close={() => showPreferences(false)}>
          <ReminderSettings owner={owner} cloud={cloud} available={app.available}
            installed={app.installed} native={app.native} studied={progress.days.has(day())} />
        </Dialog>
      )}
      {appPanel && (
        <Dialog title="Noxi on this device" close={() => showAppPanel(false)}>
          <AppSettings app={app} books={books} />
        </Dialog>
      )}
      {info && (
        <Dialog title="Your reading space" close={() => showInfo(false)}>
          <div className="account row">
            <span className="avatar">ES</span>
            <div>
              <strong>Elsie</strong>
              <p>
                <Flag /> Romanian to English
              </p>
            </div>
          </div>
          {ready && <button className="outline" onClick={() => { showInfo(false); customise(true) }}>
            <Settings2 /> Customise Home &amp; tabs
          </button>}
          {ready && <button className="outline" onClick={() => { showInfo(false); showPreferences(true) }}>
            Reminders & feedback
          </button>}
          {ready && !app.native && (
            <button className="outline" onClick={() => { showInfo(false); showAppPanel(true) }}>
              {app.installed ? 'Manage offline books' : 'Install Noxi & read offline'}
            </button>
          )}
          <h3>Continue reading</h3>
          <p>
            Select the Noxi logo or Home to return to your dashboard. Continue reading opens
            your most recent text and marks the last word you selected or scrolled to.
            Bookmarks stay separate, so you can keep a second place in the same text.
          </p>
          <h3>Reading on another device</h3>
          <p>
            Open this site with the same ChatGPT account. Your library, folders, tags, theme and
            study progress sync online. Wait for “Synced” before switching devices.
          </p>
          <button
            className="outline"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(location.origin)
                toast('Link copied')
                showInfo(false)
              } catch {
                prompt('Copy your private link', location.origin)
              }
            }}
          >
            Copy private link
          </button>
          <h3>Touch controls</h3>
          <p>Hold a book for quick actions. Swipe left on a saved word for Edit and Ignore.
            Pull down at the top to sync. Tap the expand icon in Reader for full-screen reading, then tap the page to show the controls again.</p>
          <h3>Reading accessibility</h3>
          <p>
            Open <strong>Aa</strong> in the reader or in focus mode to adjust fonts, text sizes,
            spacing and contrast. These settings sync across your devices. Reset appearance keeps
            your highlights, phrase recognition and online lookup preferences.
          </p>
          <h3>Translations</h3>
          <p>
            Tap a word to see how it’s used in that sentence. Expand the label below its meaning
            to see the example. If a match is uncertain, Noxi shows a suggestion or a general
            meaning. A different meaning on your vocabulary card stays visible.
          </p>
          <p>
            Noxi checks local clues first. Online sentence lookup can send the sentence around
            a selected word to MyMemory. Turn it off in Reading settings to send only the word
            for individual lookups. Translations are reused for up to 90 days on your account.
            MyMemory has a daily limit.
          </p>
          <h3>Romanian audio</h3>
          <p>
            Tap the speaker to listen or the tortoise to hear it more slowly. When a matching Lingua
            Libre recording is available, Noxi requests that audio file from Wikimedia Commons.
            Otherwise Mihai reads the text on your device. The first download is about 45 MB. If
            Mihai can’t load, Noxi tries a Romanian voice installed on your device.
          </p>
          <a className="link" href="/romanian/credits.txt" target="_blank" rel="noreferrer">
            Audio sources and licences
          </a>
          <h3>Expressions and idioms</h3>
          <p>
            Tap any word in a dotted phrase to translate it as a whole. Choose <strong>Word</strong>
            {' '}to study just the word you tapped. Noxi recognises common Romanian expressions
            and short phrases you save. You can turn this off in Reading settings.
          </p>
          <h3>Reading shortcuts</h3>
          <p>
            Click a word or drag across a phrase. On touchscreens, tap a word, choose{' '}
            <strong>Phrase</strong>, then tap the last word. Use keys 1–4 to save a level. Esc
            closes the selection.
          </p>
          <p>
            Blue marks unrated words across your library. Known and ignored words have no highlight.
            Choose <strong>Ignore word</strong> to skip a name, number or other word in reviews and
            statistics across books. Restore it from Vocabulary → Ignored. Phrases have their own
            ratings.
          </p>
          <button
            className="link"
            onClick={() => {
              showInfo(false)
              go('Statistics')
            }}
          >
            <Star />
            Level {progress.level} · {xpLabel(progress.total)}
          </button>
        </Dialog>
      )}
      {message && (
        <div className="toast" role="status" key={message.id}>
          {message.success && <SuccessMark />}
          {message.text}
        </div>
      )}
    </>
  )
}

function Heading({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="heading">
      <h1>{title}</h1>
      <p>{sub}</p>
    </div>
  )
}
function Dropdown({
  value,
  options,
  set,
  label,
}: {
  value: string
  options: string[]
  set: (s: string) => void
  label: string
}) {
  return (
    <label className="dropdown">
      <select value={value} aria-label={label} onChange={(e) => set(e.target.value)}>
        {options.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
      <ChevronDown />
    </label>
  )
}
export function IgnoreButton({ text, onClick }: { text: string; onClick: () => void }) {
  return (
    <button
      className="link ignoreAction"
      onClick={onClick}
      title="Exclude from reviews and statistics across all books"
    >
      <EyeOff size={16} /> {text.includes(' ') ? 'Ignore phrase' : 'Ignore word'}
    </button>
  )
}
function IgnoredList({ ignored, setIgnored }: Shared) {
  const [open, show] = useState(false)
  const [q, search] = useState('')
  const entries = Array.from(ignored)
    .filter(([key]) => key.includes(normalize(q)))
    .sort((a, b) => a[0].localeCompare(b[0], 'ro', { numeric: true }))
  return (
    <>
      <button
        className="outline"
        onClick={() => {
          search('')
          show(true)
        }}
      >
        <EyeOff /> Ignored ({ignored.size})
      </button>
      {open && (
        <Dialog title="Ignored words" close={() => show(false)}>
          <p>
            Ignored words stay in the text without highlights. They’re excluded from reviews and
            statistics across all books. Restoring a saved word brings back its previous rating and
            review schedule.
          </p>
          {ignored.size > 0 && (
            <SearchBox value={q} set={search} placeholder="Search ignored words" />
          )}
          <div className="ignoredList">
            {entries.map(([key, text]) => (
              <div className="row spread" key={key}>
                <strong lang="ro">{text}</strong>
                <button
                  className="link"
                  aria-label={'Restore ' + text}
                  onClick={() => setIgnored(text, false)}
                >
                  <RotateCcw size={16} /> Restore
                </button>
              </div>
            ))}
            {!entries.length && (
              <p>
                {ignored.size
                  ? 'No matches.'
                  : 'No ignored words. Select a word in the reader to ignore it.'}
              </p>
            )}
          </div>
        </Dialog>
      )}
    </>
  )
}
function Vocabulary(p: Shared) {
  const [dictionary, showDictionary] = useState(false)
  const [level, setLevel] = useState(0),
    [sort, order] = useState('Learning first'),
    [q, set] = useState(''),
    [type, filter] = useState('All types'),
    [edit, select] = useState<Vocab | null>(null)
  const {
    words,
    cloud: { write },
    go,
  } = p
  const rows = words
    .filter(
      (w) =>
        (!level || level === w.level) &&
        (type === 'All types' || (type === 'Words') === !normalize(w.text).includes(' ')) &&
        normalize(w.text + ' ' + w.en).includes(normalize(q)),
    )
    .sort(
      (a, b) =>
        (sort === 'Learning first'
          ? b.level - a.level
          : sort === 'Known first'
            ? a.level - b.level
            : sort === 'A–Z'
              ? a.text.localeCompare(b.text, 'ro')
              : 0) || b.created - a.created,
    )
  function save(w: Vocab) {
    p.rate(w)
    select(null)
  }
  return (
    <div className="page">
      <div className="row spread vocabTitle">
        <Heading
          title="Vocabulary"
          sub={dictionary ? 'Your personal Romanian dictionary, built from your reading history.' : 'Your saved words, phrases and sentences across all texts.'}
        />
        <div className="row vocabActions">
          <IgnoredList {...p} />
          <ExportWords words={words} books={p.books} />
        </div>
      </div>
      <div className="tabs wordViews" role="group" aria-label="Word views">
        <button aria-pressed={!dictionary} className={!dictionary ? 'active' : ''} onClick={() => showDictionary(false)}>
          <BookMarked size={17} /> Saved words
        </button>
        <button aria-pressed={dictionary} className={dictionary ? 'active' : ''} onClick={() => showDictionary(true)}>
          <BookOpen size={17} /> Dictionary
        </button>
      </div>
      {dictionary ? <PersonalDictionary {...p} /> : <>
      <div className="chips">
        {[0, ...nums].map((n) => (
          <button
            key={n}
            className={'chip l' + n + (level === n ? ' selected' : '')}
            onClick={() => setLevel(n)}
          >
            {!!n && <i className="leveldot" />}
            {n ? levels[n] : 'All'} <small>{words.filter((w) => !n || w.level === n).length}</small>
          </button>
        ))}
      </div>
      <div className="filters">
        <SearchBox value={q} set={set} placeholder="Search Romanian or English" />
        <Dropdown
          value={type}
          set={filter}
          options={['All types', 'Words', 'Phrases & sentences']}
          label="Type"
        />
        <Dropdown
          value={sort}
          set={order}
          options={['Learning first', 'Known first', 'Newest first', 'A–Z']}
          label="Sort by familiarity or date"
        />
      </div>
      {!!rows.length ? (
        <div className="table panel">
          <div className="vrow thead">
            <b>Romanian</b>
            <b>English</b>
            <b>Familiarity</b>
            <span />
          </div>
          {rows.map((w) => (
            <SwipeWord key={normalize(w.text)} term={w.text} edit={() => select(w)} ignore={() => p.setIgnored(w.text,true)}>
            <div className="vrow">
              <div>
                <button className="term" lang="ro" onClick={() => select(w)}>
                  {w.text}
                </button>
                <WordInfo text={w.text} counts={p.encounters} compact />
              </div>
              <span>{w.en || 'Add translation'}</span>
              <label className={'selectlevel l' + w.level}>
                <i className="leveldot" />
                <select
                  aria-label={'Level of ' + w.text}
                  value={w.level}
                  onChange={(e) => save({ ...w, level: +e.target.value, due: 0, interval: 0 })}
                >
                  {nums.map((n) => (
                    <option value={n} key={n}>
                      {levels[n]}
                    </option>
                  ))}
                </select>
                <ChevronDown />
              </label>
              <button className="icon" aria-label={'Edit ' + w.text} onClick={() => select(w)}>
                <Pencil />
              </button>
            </div>
            </SwipeWord>
          ))}
        </div>
      ) : (
        <Empty
          title={words.length ? 'No matches' : 'Save your first word'}
          action={
            <button className="primary" onClick={() => go('Reader')}>
              Open reader
            </button>
          }
        >
          {words.length
            ? 'Try changing your search or filters.'
            : 'Select a word or phrase in the reader and give it a level from 1 to 4.'}
        </Empty>
      )}
      </>}
      {edit && (
        <Dialog title="Edit vocabulary" close={() => select(null)}>
          <div className="voiceTitle">
            <h3 className="wrap">{edit.text}</h3>
            <AudioPrompt variant="word" text={edit.text} />
          </div>
          <WordInfo
            text={edit.text}
            counts={p.encounters}
            context={edit.context}
            contextAt={edit.contextAt}
            english={edit.en}
          />
          <label className="field">
            English
            <input
              autoFocus
              value={edit.en}
              maxLength={4000}
              onChange={(e) => select({ ...edit, en: e.target.value })}
            />
          </label>
          {!edit.en && (
            <button
              className="link"
              onClick={() => {
                const w = edit
                translate(w.text)
                  .then((en) => select((prev) => (prev === w ? { ...prev, en } : prev)))
                  .catch(() => p.toast('Please enter a meaning manually.'))
              }}
            >
              Look up translation
            </button>
          )}
          <p lang="ro">{edit.context}</p>
          <LevelButtons switches={p.switches}
            active={edit.level}
            change={(level) => select({ ...edit, level, due: 0, interval: 0 })}
          />
          <IgnoreButton
            text={edit.text}
            onClick={() => {
              p.setIgnored(edit.text, true)
              select(null)
            }}
          />
          <div className="row spread">
            <button
              className="link error"
              onClick={() => {
                if (window.confirm('Remove this entry from vocabulary and flashcards?')) {
                  const id = normalize(edit.text)
                  const old = p.cloud.cache.current[`word:${id}`]
                  if (old && !p.cloud.cache.current[`xp:${id}`])
                    write(`xp:${id}`, legacyCredit(old))
                  write(`word:${id}`, null)
                  select(null)
                }
              }}
            >
              <Trash2 />
              Remove
            </button>
            <button className="primary" onClick={() => save(edit)}>
              Save changes
            </button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
function Review(p: Shared) {
  const [group, filter] = useState('All levels'),
    [session, start] = useState<string[] | null>(null),
    [reveal, flip] = useState(false),
    [done, count] = useState(0),
    [lookup, answer] = useState(''),
    [earned, earn] = useState(0),
    [now, tick] = useState(Date.now)
  const mode = p.cloud.db['prefs:practiceMode'] || 'Translation'
  const [busy, wait] = useState(false)
  // Preserve the order of the choices when a clock update syncs mid-card.
  const [choices, setChoices] = useState<Vocab[]>([])
  useEffect(() => {
    if (choices.some((w) => p.ignored.has(normalize(w.text))))
      setChoices(choices.filter((w) => !p.ignored.has(normalize(w.text))))
  }, [p.ignored, choices])
  const pool = useMemo(() => choices.map((w) => w.en).filter(Boolean), [choices])
  const [dueOnly, limit] = useState(true)
  useEffect(() => {
    const update = () => tick(Date.now())
    const timer = setInterval(update, 10000)
    window.addEventListener('focus', update)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', update)
    }
  }, [])
  const available = p.words
    .filter(
      (w) => group === 'All levels' || (group === 'Still studying' ? w.level > 1 : w.level === 4),
    )
    .sort((a, b) => a.due - b.due || a.created - b.created)
  const due = available.filter((w) => w.due <= now)
  const upcoming = available.filter((w) => w.due > now)
  const current =
    session?.length && !p.ignored.has(session[0]) ? p.cloud.db[`word:${session[0]}`] : null
  useStudyClock(p.track, !!current, session?.[0])
  const begin = (deck: Vocab[], scheduled = true) => {
    setChoices(p.words)
    limit(scheduled)
    earn(0)
    tick(Date.now())
    start(deck.map((w) => normalize(w.text)))
    count(0)
    flip(false)
    answer('')
  }
  const next = () => {
    start((old) => old?.slice(1) || [])
    count((n) => n + 1)
    flip(false)
    answer('')
  }
  function grade(n: number) {
    if (!current || !reveal) return
    const received = p.rate({ ...current, en: current.en || lookup, level: n }, true)
    earn((old) => old + received)
    tick(Date.now())
    p.track(0, 1, 0, day(), normalize(current.text))
    next()
  }
  useHotkeys(grade, () => start(null))
  useEffect(() => {
    if (session?.length && (!current || (dueOnly && current.due > Date.now()))) {
      start((old) => old?.slice(1) || [])
      flip(false)
      answer('')
    }
  }, [session, current, dueOnly])
  useEffect(() => {
    let on = true
    wait(false)
    if (
      current &&
      !current.en &&
      !lookup &&
      (reveal || mode === 'Multiple choice' || mode === 'Fill the gap')
    ) {
      wait(true)
      translate(current.text)
        .then((en) => {
          if (on) answer(en)
        })
        .catch(() => {})
        .finally(() => {
          if (on) wait(false)
        })
    }
    return () => {
      on = false
    }
  }, [current, reveal, mode, lookup])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        current &&
        !reveal &&
        e.code === 'Space' &&
        !e.repeat &&
        !document.querySelector('dialog[open]') &&
        !(e.target as HTMLElement)?.closest('button,input,textarea')
      ) {
        e.preventDefault()
        flip(true)
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [current, reveal])
  return (
    <div className="page narrow">
      <Heading title="Flashcards" sub="Spaced repetition brings each card back when it’s due." />
      {(session === null || current) && (
        <ModePicker
          mode={mode}
          home={session === null}
          change={(m) => {
            if (mode === m) return
            stopAudio()
            p.cloud.write('prefs:practiceMode', m)
            flip(false)
          }}
        />
      )}
      {session === null ? (
        <>
          <div className="chips">
            {['All levels', 'Still studying', 'Learning'].map((s) => (
              <button
                key={s}
                onClick={() => filter(s)}
                className={'chip ' + (group === s ? 'selected' : '')}
              >
                {s}
              </button>
            ))}
          </div>
          {available.length ? (
            <div className="panel reviewHome">
              <div className="reviewHead">
                <div className="deckSymbol">
                  <Layers3 />
                </div>
                <div>
                  <h2>{due.length ? due.length + ' due for review' : 'All caught up'}</h2>
                  <p>
                    {available.length} {available.length === 1 ? 'card' : 'cards'} ·{' '}
                    {group === 'All levels'
                      ? 'Levels 1–4'
                      : group === 'Learning'
                        ? 'Level 4'
                        : 'Levels 2–4'}
                  </p>
                </div>
                {!!due.length && (
                  <button className="primary" onClick={() => begin(due)}>
                    Start review
                  </button>
                )}
              </div>
              {!!upcoming.length && (
                <div className="dueList">
                  <h3>
                    <CalendarClock />
                    Upcoming reviews
                  </h3>
                  {upcoming.slice(0, 4).map((w) => (
                    <div key={normalize(w.text)} className={'row l' + w.level}>
                      <i className="leveldot" />
                      <span lang="ro">{w.text}</span>
                      <time title={new Date(w.due).toLocaleString('en-GB')}>
                        {dueText(w.due, now)}
                      </time>
                    </div>
                  ))}
                  {upcoming.length > 4 && <small>+ {upcoming.length - 4} more scheduled</small>}
                </div>
              )}
              <div className="practice">
                <button className="outline" onClick={() => begin(available, false)}>
                  Practise all {available.length}
                </button>
                <small>
                  Early practice keeps the next review date if your rating stays the same.
                </small>
              </div>
              <details className="xpHelp">
                <summary>
                  How spaced repetition works <ChevronDown />
                </summary>
                <p>
                  New learning cards are ready now. After a scheduled review, Learning repeats in 10
                  minutes. Familiar, Confident and Known start at 1, 3 and 7 days. Successful
                  reviews stretch the gap. A lower rating brings a card back sooner.
                </p>
                <p>
                  Scheduled reviews earn XP. During early practice you can earn XP for a new
                  personal best.
                </p>
              </details>
            </div>
          ) : (
            <Empty
              title="No cards in this deck"
              action={
                <button className="primary" onClick={() => p.go('Reader')}>
                  Open reader
                </button>
              }
            >
              Save a word as Learning with key 4 or choose another deck.
            </Empty>
          )}
        </>
      ) : current ? (
        <>
          <div className="spread row">
            <strong>
              Card {done + 1} of {session.length + done}
            </strong>
            <div className="row reviewActions">
              <IgnoreButton text={current.text} onClick={() => p.setIgnored(current.text, true)} />
              <button className="link" onClick={() => start(null)}>
                End review
              </button>
            </div>
          </div>
          <div className="progress" role="progressbar" aria-label="Cards reviewed"
            aria-valuenow={done} aria-valuemax={session.length + done}>
            <i style={{ width: (100 * done) / (session.length + done) + '%' }} />
          </div>
          <PracticeCard
            key={session[0] + ':' + mode}
            mode={mode}
            card={current}
            pool={pool}
            busy={busy}
            meaning={current.en || lookup}
            reveal={reveal}
            show={() => flip(true)}
          >
            <h3>
              {current.en || lookup || (busy ? <Placeholder label="Looking up the meaning…" /> : 'No saved meaning')}
            </h3>
            {!current.en && !lookup && !busy && (
              <button
                className="link"
                onClick={() => {
                  const val = prompt('English meaning')
                  if (val) answer(val)
                }}
              >
                Add your translation
              </button>
            )}
            <p>How well did you know it?</p>
            <div className="reviewGrading">
              <small>Next review</small>
              <LevelButtons switches={p.switches}
                dueCard={current}
                change={grade}
                betterThan={
                  current.due <= now
                    ? 5
                    : (p.cloud.db[`xp:${normalize(current.text)}`]?.best ?? current.level)
                }
              />
            </div>
          </PracticeCard>
        </>
      ) : (
        <Empty
          title="Review complete"
          complete={done > 0}
          action={
            <button className="primary" onClick={() => start(null)}>
              Back to decks
            </button>
          }
        >
          You reviewed <Count value={done} enter /> {done === 1 ? 'card' : 'cards'} and earned{' '}
          <Count value={earned} format={xpLabel} enter />.
          {upcoming.length > 0 && (
            <span className="nextDue">Next review · {dueText(upcoming[0].due, now)}</span>
          )}
        </Empty>
      )}
    </div>
  )
}
function Statistics({ progress, words, books }: Shared) {
  const { days } = progress
  let streak = 0
  const offset = days.has(day()) ? 0 : 1
  while (days.has(day(dayBefore(streak + offset)))) streak++
  const total = [...days.values()].reduce((a, v) => a + v.seconds, 0),
    reviews = progress.reviews
  const wc = words.filter((w) => !normalize(w.text).includes(' ')).length,
    pc = words.length - wc
  const week = Array.from({ length: 7 }, (_, i) => dayBefore(6 - i))
  const peak = Math.max(60, ...week.map((d) => days.get(day(d))?.seconds || 0))
  const stats = [
    [BookMarked, words.length, 'Saved entries', undefined],
    [Clock3, total, 'Active reading', duration],
    [Layers, reviews, 'Cards reviewed', undefined],
    [ChartNoAxesColumn, streak, 'Day streak', undefined],
  ] as const
  return (
    <div className="page">
      <Heading title="Statistics" sub="Your reading and review activity across devices." />
      <Experience progress={progress} />
      <ActivityGrid days={days} />
      {progress.ambiguous && (
        <p className="lookupHelp">
          Some earlier reviews were saved as daily totals. The calendar may include ignored cards
          from those days. The overall count excludes them.
        </p>
      )}
      <div className="metrics">
        {stats.map(([Icon, n, title, format]) => (
          <div key={title} className="panel metric">
            <Icon />
            <strong><Count value={n} format={format} enter /></strong>
            <span>{title}</span>
          </div>
        ))}
      </div>
      <div className="statgrid">
        <div className="panel stat">
          <h2>Reading time</h2>
          <p>Last 7 days</p>
          <div className="bars">
            {week.map((d) => {
              const t = days.get(day(d))?.seconds || 0
              return (
                <div key={day(d)}>
                  <small><Count value={t} format={duration} /></small>
                  <span style={{ height: Math.max(3, (140 * t) / peak) }} />
                  <small>{d.toLocaleDateString('en-GB', { weekday: 'short' })}</small>
                </div>
              )
            })}
          </div>
        </div>
        <div className="panel stat">
          <h2>Familiarity</h2>
          <p>
            <Count value={wc} /> {wc === 1 ? 'word' : 'words'} · <Count value={pc} />{' '}
            {pc === 1 ? 'phrase or sentence' : 'phrases and sentences'}
          </p>
          {nums.map((n) => {
            const count = words.filter((w) => w.level === n).length
            return (
              <div className={'statlevel l' + n} key={n}>
                <div className="row">
                  <i className="leveldot" />
                  {levels[n]}
                  <b><Count value={count} /></b>
                </div>
                <div className="progress">
                  <i style={{ width: (count * 100) / Math.max(1, words.length) + '%' }} />
                </div>
              </div>
            )
          })}
        </div>
      </div>
      <small>
        {books.length} {books.length === 1 ? 'text' : 'texts'} in your library. Reading and review
        timers pause after two minutes without interaction or when you leave the tab.
      </small>
    </div>
  )
}

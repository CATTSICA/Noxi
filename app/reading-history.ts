import { bookmarkPercent, parsePage, regex, splitPages, type Book, type Position, type Store } from './model'

// A library import, a bookmark and a reading position are separate events.
// Only books still present in the library can be resumed.
export function readingHistory(books: Book[], db: Store) {
  const current = db['current:id']
  const recent = books.flatMap((book) => {
    const pos = db[`pos:${book.id}`]
    return pos && Number.isFinite(pos.when) ? [{ book, pos }] : []
  })
  recent.sort((a, b) =>
    b.pos.when - a.pos.when || Number(b.book.id === current) - Number(a.book.id === current),
  )
  const unfinished = (book: Book) => !db[`finished:${book.id}`]
  const featured = recent.find(({ book }) => unfinished(book))?.book ||
    books.find(book => book.id === current && unfinished(book)) ||
    books.find(unfinished) || recent[0]?.book || books[0]
  return { featured, recent }
}

// Page offsets are relative to the trimmed text of that page. Resolve them
// against the same token boundaries the reader renders, including punctuation.
export function readingPosition(pages: string[], saved?: Position): Position | undefined {
  if (!saved || !pages.length) return
  const page = Number.isSafeInteger(saved.page)
    ? Math.max(0, Math.min(saved.page, pages.length - 1))
    : 0
  const text = pages[page]
  const { words } = parsePage(text)
  const offset = Number.isSafeInteger(saved.at) ? saved.at : 0
  const word = words.find((w) => w.end > offset) || words.at(-1)
  const at = word?.start || 0
  return { page, at, when: saved.when, label: text.slice(at, at + 65).trim() }
}

export function readingPreview(book: Book, body: string, saved?: Position) {
  const starts: number[] = []
  const pages = splitPages(body, starts, book.chapters)
  const pos = readingPosition(pages, saved)
  const page = pos?.page ?? 0
  const text = pages[page] || ''
  const at = pos?.at ?? 0
  const chapter = book.chapters?.findLast((c) => c.at <= starts[page])?.title
  const excerpt = text.slice(at, at + 105).trim().replace(/\s+/gu, ' ')
  const cut = text.length > at + 105
  const snippet = cut ? excerpt.replace(/\s+\S*$/u, '') + '…' : excerpt
  // Count without retaining an array of every matched word in a long book.
  let words = 0
  if (pos) {
    const tokens = new RegExp(regex)
    while (tokens.test(body)) words++
  }
  const percent = pos ? bookmarkPercent(pages, pos, words) : '0%'
  return { pos, page, total: pages.length, chapter, snippet, percent }
}

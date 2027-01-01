import { openDB, type DBSchema } from 'idb'
import { accountDisplay } from './account-display'
import { readingStyle } from './reading-display'
import { splitPages, type Book, type Store } from './model'
import { offlineGlossary } from './story'

export const offlineOwner = 'noxi-offline-owner-v1'
type Entry = Pick<Book, 'id' | 'title' | 'author'> & {
  contents?: { page: number; title: string }[]
}

// Store chapter destinations with the exact downloaded copy. A later library
// refresh must not attach new offsets to the old, still-offline text.
export function offlineCopy(book: Book, body: string) {
  const { id, title, author, chapters } = book
  const starts: number[] = []
  const pages = splitPages(body, starts, chapters)
  const indices = new Map(starts.map((at, i) => [at, i]))
  const contents = chapters?.flatMap(chapter => {
    const page = indices.get(chapter.at)
    return page === undefined ? [] : [{ page, title: chapter.title }]
  })
  return { entry: { id, title, author, contents }, pages }
}
type State = {
  owner: string
  books: Entry[]
  progress: Record<string, unknown>
  meanings: Record<string, string>
  style: ReturnType<typeof readingStyle>
  dark: boolean
  contrast: string
  haptics: boolean
}
interface OfflineDB extends DBSchema {
  data: { key: string; value: State | string[] }
}

// The offline document only reads this store. It keeps edits separately until
// the signed-in app has durably imported them into the normal sync queue.
async function shelf() {
  return openDB<OfflineDB>('noxi-offline-v1', 1, {
    upgrade(db) { db.createObjectStore('data') },
  })
}
export async function activateShelf(owner: string) {
  const old = localStorage.getItem(offlineOwner)
  if (old && old !== owner) localStorage.removeItem(offlineOwner)
  const db = await shelf()
  try {
    const tx = db.transaction('data', 'readwrite')
    const profile = await tx.store.get('profile') as State | undefined
    const reset = !owner || (profile && profile.owner !== owner)
    if (reset) await tx.store.clear()
    await tx.done
    if (owner) localStorage.setItem(offlineOwner, owner)
    return reset ? [] : profile?.books.map(b => b.id) || []
  } finally { db.close() }
}
function snapshot(owner: string, books: Entry[], store: Store) {
  const progress: Record<string, unknown> = {}
  const meanings = offlineGlossary()
  if (books.length) {
    for (const { id } of books) {
      progress['pos:' + id] = store[`pos:${id}`]
      progress['finished:' + id] = store[`finished:${id}`]
      progress['mark:' + id] = store[`mark:${id}`]
    }
    for (const k of Object.keys(store)) {
      if (!k.startsWith('word:')) continue
      const en = store[k as `word:${string}`]?.en
      if (en) meanings[k] = en
    }
  }
  const display = accountDisplay(store)
  progress['prefs:reader:continuous'] = display.continuous
  return {
    owner, books, progress, meanings, style: readingStyle(display),
    haptics: store['prefs:haptics'] !== false,
    contrast: display.contrast, dark: store['prefs:theme'] === 'dark',
  }
}
type Edit = { book: Book; body: string } | { remove: string } | { clear: true }
// One read/write transaction means a failed download never leaves a phantom
// entry. Read the current index inside it, so a background refresh cannot undo
// a more recent Save or Remove from a different tab.
export async function updateShelf(owner: string, store: Store, edit?: Edit) {
  const incoming = edit && 'book' in edit ? edit : null
  const copy = incoming && offlineCopy(incoming.book, incoming.body)
  if (copy && !copy.pages.length) throw Error('Empty text')
  const db = await shelf()
  try {
    const tx = db.transaction('data', 'readwrite')
    const data = tx.store
    const prior = await data.get('profile') as State | undefined
    if (localStorage.getItem(offlineOwner) !== owner || (prior && prior.owner !== owner))
      throw Error('Account changed')
    if (edit && 'clear' in edit) {
      await data.clear()
      await tx.done
      return []
    }
    const books: Entry[] = []
    for (const item of prior?.books || []) {
      const book = item.id === 'cluj' ? item : store[`book:${item.id}`]
      if (!book || (edit && 'remove' in edit && item.id === edit.remove)) {
        await data.delete('text:' + item.id)
      } else {
        const { id, title, author } = book
        books.push({ id, title, author, contents: item.contents })
      }
    }
    if (copy) {
      const { id } = copy.entry
      if (id !== 'cluj' && !store[`book:${id}`]) throw Error('Text removed')
      const at = books.findIndex(b => b.id === id)
      if (at === -1) books.push(copy.entry)
      else books[at] = copy.entry
      await data.put(copy.pages, 'text:' + id)
    }
    if (books.length) {
      await data.put(snapshot(owner, books, store), 'profile')
    } else await data.clear()
    await tx.done
    return books.map(b => b.id)
  } finally { db.close() }
}

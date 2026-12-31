import { openDB, type DBSchema } from 'idb'
import { digest, translationKey, validAnswer, unavailable, type Translation } from './translation'

interface LocalTranslations extends DBSchema {
  answers: { key: string; value: Translation; indexes: { expires: number } }
}

function openTranslations() {
  return openDB<LocalTranslations>('noxi-translations-v1', 1, {
    upgrade(db) {
      db.createObjectStore('answers').createIndex('expires', 'expires')
    },
  })
}
let database: ReturnType<typeof openTranslations> | undefined
const local = () => (database ??= openTranslations())

async function store(key: string, result: Translation) {
  const db = await local()
  await db.put('answers', result, key)
  // Remove expired rows incrementally, avoiding a long transaction on a first visit back.
  const range = IDBKeyRange.upperBound(Date.now())
  const tx = db.transaction('answers', 'readwrite')
  const cleanup = tx.store
    .index('expires')
    .getAllKeys(range, 50)
    .then((keys) => Promise.all(keys.map((k) => tx.store.delete(k))))
  await Promise.all([cleanup, tx.done])
}

// Some embedded browsers expose Web Locks but reject lock requests.
// Only fall back when the callback never ran, so a failed lookup isn't repeated.
async function withLock(key: string, run: () => Promise<Translation>) {
  let started = false
  try {
    if (key && globalThis.navigator?.locks)
      return await navigator.locks.request('noxi-translation-' + key, () => {
        started = true
        return run()
      })
  } catch (error) {
    if (started) throw error
  }
  return run()
}

type Load = (text: string, reverse: boolean) => Promise<Translation>

export function translationCache(owner: string, load: Load) {
  const memory = new Map<string, Translation>()
  const pending = new Map<string, Promise<string>>()
  function peek(text: string, reverse = false) {
    const key = translationKey(text, reverse)
    const value = memory.get(key)
    if (value && value.expires > Date.now()) return value.answer
    return ''
  }

  async function resolve(text: string, reverse: boolean, key: string) {
    const diskKey =
      owner && typeof indexedDB !== 'undefined' && globalThis.crypto?.subtle
        ? await digest(JSON.stringify([owner, key]))
        : ''
    async function readOrLoad() {
      if (diskKey) {
        try {
          const saved = await (await local()).get('answers', diskKey)
          if (saved && saved.expires > Date.now() && validAnswer(saved.answer)) return saved
        } catch {
          /* Private browsing may disable storage. */
        }
      }
      const result = await load(text, reverse)
      if (!validAnswer(result.answer)) throw new Error(unavailable)
      if (diskKey) await store(diskKey, result).catch(() => {})
      return result
    }
    // A second tab reads the committed result when the first releases its lock.
    const result = await withLock(diskKey, readOrLoad)
    memory.set(key, result)
    if (memory.size > 2000) memory.delete(memory.keys().next().value!)
    return result.answer
  }

  function get(text: string, reverse = false) {
    const value = peek(text, reverse)
    if (value) return Promise.resolve(value)
    const key = translationKey(text, reverse)
    const existing = pending.get(key)
    if (existing) return existing
    const task = resolve(text, reverse, key).finally(() => pending.delete(key))
    pending.set(key, task)
    return task
  }
  return { get, peek }
}

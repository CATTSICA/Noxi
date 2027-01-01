import type { Book, Store } from './model'
import type { ReadingDisplay } from './reading-display'
import { starter, story } from './story'

export type BackupReceipt = {
  created: number
  verified: number | null
  size: number
  fingerprint: string
  revision: number
  settings: string
  name: string
}

export function lastExport(key: string): BackupReceipt | null {
  try {
    const value = JSON.parse(localStorage.getItem(key) || 'null')
    if (
      value && typeof value.name === 'string' && typeof value.settings === 'string' &&
      typeof value.fingerprint === 'string' && Number.isSafeInteger(value.created) &&
      Number.isSafeInteger(value.revision) && Number.isSafeInteger(value.size) &&
      (value.verified === null || Number.isSafeInteger(value.verified))
    ) return value
  } catch {}
  return null
}

export function backupStatus(
  receipt: BackupReceipt | null,
  settings: ReadingDisplay,
  cloud: { status: string; revision: number; pending: number },
) {
  if (!receipt) return 'No export recorded in this browser'
  if (cloud.pending || receipt.settings !== JSON.stringify(settings)) return 'Changes since export'
  if (cloud.status !== 'Synced') return 'Waiting for sync to check changes'
  if (receipt.revision !== cloud.revision) return 'Changes since export'
  return receipt.verified ? 'File verified' : 'Download requested'
}

async function fingerprint(file: Blob) {
  const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
}
export async function matchesExport(file: Blob, receipt: BackupReceipt) {
  return file.size === receipt.size && (await fingerprint(file)) === receipt.fingerprint
}

async function getAsset(book: Book, cover: boolean, signal?: AbortSignal) {
  const params = new URLSearchParams({ id: book.id })
  if (cover) params.set('cover', book.cover!)
  const response = await fetch('/api/books?' + params, { cache: 'no-store', signal })
  const media = cover ? 'image/jpeg' : 'text/plain'
  if (!response.ok || !response.headers.get('content-type')?.startsWith(media))
    throw Error('Could not download ' + book.title)
  if (!cover) {
    const text = await response.text()
    if (!text.trim()) throw Error('Empty text')
    return text
  }
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (!bytes.length) throw Error('Empty cover')
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  }
  return 'data:image/jpeg;base64,' + btoa(binary)
}

// Keep the exported data portable. Never serialise runtime objects, queued
// requests, usage records, authentication or transient translation caches.
export async function prepareBackup(
  db: Store,
  revision: number,
  settings: ReadingDisplay,
  progress: (done: number, total: number) => void,
  signal?: AbortSignal,
) {
  const created = Date.now()
  const records = Object.fromEntries(Object.entries(db).filter(([key]) => !key.startsWith('usage:')))
  const books = Object.entries(db)
    .filter(([key]) => key.startsWith('book:'))
    .map(([, value]) => value as Book)
  const header = JSON.stringify({
    format: 'noxi-backup', version: 1, created: new Date(created).toISOString(),
    revision, settings, records, starter: { ...starter, text: story },
  })
  const parts: BlobPart[] = [header.slice(0, -1), ',"library":[']
  progress(0, books.length)
  for (const [index, book] of books.entries()) {
    signal?.throwIfAborted()
    const text = await getAsset(book, false, signal)
    const cover = book.cover ? await getAsset(book, true, signal) : undefined
    parts.push(index ? ',' : '', JSON.stringify({ id: book.id, title: book.title, text, cover }))
    progress(index + 1, books.length)
  }
  parts.push(']}')
  const file = new Blob(parts, { type: 'application/json' })
  const receipt: BackupReceipt = {
    created, verified: null, size: file.size, fingerprint: await fingerprint(file),
    revision, settings: JSON.stringify(settings),
    name: 'Noxi-backup-' + new Date(created).toISOString().slice(0, 19).replaceAll(':', '-') + 'Z.json',
  }
  signal?.throwIfAborted()
  return { file, receipt }
}

'use client'
import { useState } from 'react'
import { ChevronDown, Plus, X } from 'lucide-react'
import type { Book, Store, Shelf } from './model'
import type { Cloud } from './sync'

export type Folder = { id: string; name: string }
export const keyFor = (text: string) => text.trim().normalize('NFC').toLocaleLowerCase('ro')
const byName = (a: string, b: string) => a.localeCompare(b, 'ro', { numeric: true, sensitivity: 'base' })
export function foldersFor(db: Store): Folder[] {
  return Object.entries(db)
    .flatMap(([k, name]) =>
      k.startsWith('folder:') && typeof name === 'string' && name.trim()
        ? [{ id: k.slice(7), name }]
        : [],
    )
    .sort((a, b) => byName(a.name, b.name))
}
export function checkName(name: string, folders: Folder[], id?: string) {
  if (!name.trim()) return 'Enter a folder name.'
  if (
    ['all texts', 'unfiled'].includes(keyFor(name)) ||
    folders.some((f) => f.id !== id && keyFor(f.name) === keyFor(name))
  )
    return 'That folder name is already in use.'
  return ''
}
// Resolve missing folders as Unfiled. Removing a folder never rewrites another device's tag edits.
export function shelfFor(db: Store, id: string): Shelf {
  const item = db[`shelf:${id}`]
  return {
    folder: item?.folder && db[`folder:${item.folder}`] ? item.folder : '',
    tags: Array.isArray(item?.tags) ? item.tags.filter((t) => typeof t === 'string' && t.trim()) : [],
  }
}
function distinct(tags: string[], known: string[] = []) {
  const used = new Map<string, string>()
  const existing = new Map(known.map((t) => [keyFor(t), t]))
  for (const t of tags) {
    const k = keyFor(t)
    if (k && !used.has(k)) used.set(k, existing.get(k) || t.normalize('NFC').trim())
  }
  return [...used.values()]
}
export function tagsFor(db: Store, books: Book[]) {
  return distinct(books.flatMap((b) => shelfFor(db, b.id).tags)).sort(byName)
}
export function useOrganisation(cloud: Cloud, books: Book[], start: Shelf) {
  const { db, write } = cloud
  const folders = foldersFor(db),
    available = tagsFor(db, books)
  const [folder, choose] = useState(start.folder),
    [name, rename] = useState(''),
    [tags, update] = useState(start.tags),
    [pending, type] = useState('')
  const newFolder = folder === 'new'
  const current = newFolder || db[`folder:${folder}`] ? folder : ''
  const error = newFolder ? checkName(name, folders) : ''
  const combined = (more: string[]) => distinct([...tags, ...more], available)
  const tooLarge = JSON.stringify(combined(pending.split(','))).length > 90000
  function add() {
    update(combined(pending.split(',')))
    type('')
  }
  function save(id: string) {
    const chosen = newFolder ? crypto.randomUUID() : current
    const values = combined(pending.split(','))
    if (newFolder) write(`folder:${chosen}`, name.trim())
    if (chosen || values.length || db[`shelf:${id}`])
      write(`shelf:${id}`, chosen || values.length ? { folder: chosen, tags: values } : null)
  }
  const suggestions = available.filter(
    (t) => !tags.some((v) => keyFor(v) === keyFor(t)) && keyFor(t).includes(keyFor(pending)),
  )
  const fields = (
    <div className="shelfFields">
      <label className="field">
        Folder
        <span className="dropdown">
          <select aria-label="Folder" value={current} onChange={(e) => choose(e.target.value)}>
            <option value="">Unfiled</option>
            {folders.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
            <option value="new">+ New folder</option>
          </select>
          <ChevronDown />
        </span>
      </label>
      {newFolder && (
        <label className="field">
          New folder name
          <input
            value={name}
            onChange={(e) => rename(e.target.value)}
            placeholder="e.g. Short stories"
            maxLength={70}
          />
          {name && error && <small className="error">{error}</small>}
        </label>
      )}
      <div className="field">
        <label htmlFor="shelf-tag">
          Tags <small>Separate with commas</small>
        </label>
        {tags.length > 0 && (
          <div className="tagRow">
            {tags.map((t) => (
              <button
                type="button"
                className="tagPill selected"
                key={t}
                aria-label={'Remove tag ' + t}
                onClick={() => update(tags.filter((v) => v !== t))}
              >
                <span>{t}</span>
                <X />
              </button>
            ))}
          </div>
        )}
        <div className="row tagInput">
          <input
            id="shelf-tag"
            value={pending}
            placeholder="Add a tag"
            maxLength={500}
            onChange={(e) => type(e.target.value)}
            onKeyDown={(e) => {
              if (!e.nativeEvent.isComposing && (e.key === 'Enter' || e.key === ',')) {
                e.preventDefault()
                add()
              }
            }}
          />
          <button
            type="button"
            className="outline"
            aria-label="Add tag"
            disabled={!pending.trim()}
            onClick={add}
          >
            <Plus />
          </button>
        </div>
        {tooLarge && <small className="error">Remove some tags to fit the sync limit.</small>}
        {suggestions.length > 0 && (
          <div className="tagRow suggestions">
            {suggestions.map((t) => (
              <button
                type="button"
                key={t}
                className="tagPill"
                onClick={() => {
                  update(combined([t]))
                  type('')
                }}
              >
                <Plus />
                <span>{t}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
  return { save, fields, invalid: !!error || tooLarge }
}

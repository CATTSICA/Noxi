import { readDisplay, type ReadingDisplay } from './reading-display'

// Each preference is a separate sync record. A size change on the phone
// must not overwrite an unrelated contrast change on another device.
export type DisplayField = keyof ReadingDisplay
export type DisplayStore = {
  [key in DisplayField as `prefs:reader:${key}`]?: ReadingDisplay[key]
}
export const displayFields = Object.keys(readDisplay(null)) as DisplayField[]
export const displayKey = (name: DisplayField) => `prefs:reader:${name}` as const

export function accountDisplay(db: DisplayStore) {
  const values = Object.fromEntries(displayFields.map((field) => [field, db[displayKey(field)]]))
  return readDisplay(JSON.stringify({ ...values, highlightVersion: 2 }))
}

export function validDisplayChange(key: string, value: unknown) {
  if (!key.startsWith('prefs:reader:')) return true
  const field = displayFields.find((name) => displayKey(name) === key)
  return !!field && (value === null || readDisplay(JSON.stringify({ [field]: value, highlightVersion: 2 }))[field] === value)
}

// Older builds kept one browser-wide preference object. Claim it for just
// the first signed-in account. Never seed settings from a fresh device.
export function legacyDisplay(db: DisplayStore, owner: string, storage?: Pick<Storage, 'getItem' | 'setItem'>) {
  try {
    const device = storage || localStorage
    const raw = device.getItem('lumi-display')
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return []
    const claim = device.getItem('noxi-legacy-display-owner')
    if (claim && claim !== owner) return []
    if (!claim) device.setItem('noxi-legacy-display-owner', owner)
    const display = readDisplay(raw)
    return displayFields.flatMap((field) => {
      const k = displayKey(field)
      // The lowest positive timestamp makes a concurrent explicit edit win.
      return db[k] === undefined ? [{ k, data: display[field], stamp: 1 }] : []
    })
  } catch {
    return []
  }
}

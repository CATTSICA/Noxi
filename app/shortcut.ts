import { isPublic } from './article'

export const importHash = '#import='
const resumeKey = 'noxi-safari-import'
export function articleFromHash(hash: string) {
  if (!hash.startsWith(importHash)) return
  const encoded = hash.slice(importHash.length)
  if (encoded.length > 24000 || /[\r\n]/.test(encoded)) return
  try {
    // Decode the Shortcut's outer layer exactly once. Preserve the article's
    // own query parameters, plus signs and escaped path components.
    const raw = /^https?:\/\//i.test(encoded) ? encoded : decodeURIComponent(encoded)
    if (!/^https?:\/\//i.test(raw) || /[\r\n]/.test(raw) || raw.length > 8000) return
    const url = new URL(raw)
    if (!isPublic(url)) return
    url.hash = ''
    return url.href
  } catch {
    return
  }
}

// A sign-in round trip can discard the fragment. Keep a single public article
// URL in this tab for up to ten minutes, never in the account's sync store.
export function rememberArticle() {
  const hash = location.hash
  if (!articleFromHash(hash)) return
  try {
    sessionStorage.setItem(resumeKey, JSON.stringify({ hash, until: Date.now() + 600000 }))
  } catch {}
}
export function incomingArticle() {
  let hash = location.hash
  try {
    const pending = sessionStorage.getItem(resumeKey)
    sessionStorage.removeItem(resumeKey)
    if (!hash && pending) {
      const value = JSON.parse(pending)
      if (value.until > Date.now() && typeof value.hash === 'string') hash = value.hash
    }
  } catch {}
  if (!hash.startsWith(importHash)) return
  return articleFromHash(hash) || ''
}

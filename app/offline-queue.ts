export const travelKey = (owner: string) => 'noxi-offline-edits-v1:' + owner
type Change = { k: string; data: unknown; stamp: number }
type Queue = Record<string, Change>

// Read each account's waiting edits independently. A later website change
// always wins over a stale edit from the offline document.
export function waiting(owner: string, queue: Queue, raw: string | null) {
  const rows: Change[] = []
  if (!owner || !raw) return rows
  const saved = JSON.parse(raw) as Queue
  for (const [k, item] of Object.entries(saved)) {
    if (!/^(prefs:reader:continuous|prefs:reader:size|current:id|(?:pos|mark|finished):(?:cluj|[a-f0-9-]{36})|activity:\d{4}-\d{2}-\d{2}:[a-f0-9-]{36})$/.test(k)) continue
    if (item?.k !== k || !Number.isSafeInteger(item.stamp) || item.stamp <= 0 ||
        item.data === undefined || item.stamp <= (queue[k]?.stamp || 0)) continue
    if (k.startsWith('finished:') && item.data !== true && item.data !== null) continue
    if (k === 'prefs:reader:continuous' && typeof item.data !== 'boolean') continue
    if (k === 'prefs:reader:size' && (typeof item.data !== 'number' ||
        !Number.isInteger(item.data) || item.data < 14 || item.data > 48)) continue
    rows.push(item)
  }
  return rows
}

// A real sign-out or account mismatch is different from network loss.
// The offline shelf listens only while its signed-in app is mounted.
export function checkSyncAccount(response: Response, owner: string) {
  if (([401, 403, 409].includes(response.status) || response.redirected) &&
      typeof window !== 'undefined' && typeof window.dispatchEvent === 'function')
    window.dispatchEvent(new CustomEvent('noxi:session-ended', { detail: owner }))
}

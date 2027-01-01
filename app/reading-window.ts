// The reader renders book offsets. Stored positions stay relative to splitPages,
// so older bookmarks, downloaded copies and other devices use the same coordinates.
export function pageFor(starts: number[], at: number) {
  let lo = 0,
    hi = starts.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (starts[mid] <= at) lo = mid + 1
    else hi = mid
  }
  return Math.max(0, lo - 1)
}

export function readingWindow(pages: string[], page: number, continuous: boolean) {
  let left = page,
    right = page
  if (continuous) {
    // Buffer text in both directions. Short EPUB chapters can occupy less than a screen.
    for (let n = 0; left > 0 && n < 3600 && page - left < 16;) n += pages[--left].length
    for (let n = 0; right + 1 < pages.length && n < 3600 && right - page < 16;)
      n += pages[++right].length
  }
  return { left, right }
}

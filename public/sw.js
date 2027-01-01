// Only static, account-neutral resources belong here. The regular site and all
// authenticated responses stay network-only. Increment on offline UI changes.
const version = 'noxi-shell-v3'
const files = new Map([
  ['/offline.html', 'text/html'],
  ['/reader-touch.js', 'javascript'],
  ['/offline-reader.js', 'javascript'],
  ['/offline.css', 'text/css'],
  ['/favicon.svg', 'image/svg+xml'],
])
const request = path => new URL(path, self.location.origin).href

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(version)
    await Promise.all([...files].map(async ([path, mime]) => {
      const url = request(path)
      // Asset hosts may canonicalise /offline.html to /offline.
      const res = await fetch(url, { cache: 'reload', redirect: path === '/offline.html' ? 'follow' : 'error' })
      if (res.redirected && (path !== '/offline.html' || ![request('/offline'), request('/offline/')].includes(res.url)))
        throw Error('Unexpected redirect')
      if (!res.ok || !res.headers.get('content-type')?.includes(mime))
        throw Error('Could not prepare ' + path)
      if (path === '/offline.html') {
        const html = await res.text()
        if (!html.includes('id="noxi-shelf"')) throw Error('Missing Noxi offline reader')
        await cache.put(url, new Response(html, { headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Security-Policy': "default-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
        } }))
      } else await cache.put(url, res)
    }))
    // Offline store and document schema are compatible with v1. Activate the
    // push handler now so a newly enabled subscription can receive a reminder.
    await self.skipWaiting?.()
  })())
})
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter(k => k.startsWith('noxi-shell-') && k !== version).map(k => caches.delete(k)))
    await self.clients.claim()
  })())
})
self.addEventListener('fetch', event => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin || url.search) return
  const cached = async path => (await caches.open(version)).match(request(path))
  if (req.mode === 'navigate' && url.pathname === '/') {
    // A redirect, 401, 403 or HTTP error must never unlock a local copy.
    event.respondWith(fetch(req).catch(async () => (await cached('/offline.html')) || Response.error()))
  } else if (files.has(url.pathname) && url.pathname !== '/offline.html') {
    event.respondWith(cached(url.pathname).then(hit => hit || fetch(req)))
  }
})

// Safari requires an immediate, visible notification for every push. The
// scheduler checks synced study days before dispatch, never in this handler.
self.addEventListener('push', event => {
  event.waitUntil(self.registration.showNotification('Noxi · Keep your streak going', {
    body: 'A few lines of Romanian or one flashcard can keep your day on track.',
    icon: '/noxi-192.png',
    tag: 'noxi-study',
  }))
})
self.addEventListener('notificationclick', event => {
  event.notification.close()
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const reader = windows.find(client => {
      const url = new URL(client.url)
      return url.origin === self.location.origin && url.pathname === '/'
    })
    if (reader) return reader.focus()
    return self.clients.openWindow(request('/#home'))
  })())
})

// Self-contained so cold launch doesn't depend on a particular deployment's
// React chunks or a cached copy of the user's authenticated HTML.
(() => {
  'use strict'
  const find = s => document.querySelector(s)
  const el = tag => document.createElement(tag)
  const list = find('#list'), shelf = find('#noxi-shelf'), article = find('article')
  const prose = find('#prose'), status = find('#status')
  const tools = find('#tools'), meaning = find('footer')
  const ownerKey = 'noxi-offline-owner-v1'
  const token = /\p{N}+(?:[.,]\p{N}+)*|[\p{L}\p{M}]+(?:[-‐‑’'][\p{L}\p{M}]+)*/gu
  let db, owner, profile, book, pages, page, lastAt, selected
  let scrollTimer, reconnecting = false, drawing = false, dirty = false
  let lastActive = 0, lastTick = 0, session = '', elapsed = 0
  let pending = {}
  const queueKey = () => 'noxi-offline-edits-v1:' + owner
  const get = key => Object.hasOwn(pending, key) ? pending[key].data : profile?.progress[key]
  const read = key => new Promise((resolve, reject) => {
    const req = db.transaction('data').objectStore('data').get(key)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  function persist() {
    try {
      if (!owner || localStorage.getItem(ownerKey) !== owner) throw Error()
      localStorage.setItem(queueKey(), JSON.stringify(pending))
      dirty = false
      return true
    } catch {
      dirty = true
      status.textContent = 'Couldn’t save your place. Free some device storage before closing Noxi.'
      return false
    }
  }
  function change(k, data) {
    pending[k] = { k, data, stamp: Math.max(Date.now(), (pending[k]?.stamp || 0) + 1) }
  }
  function position() {
    const at = lastAt || 0
    return { page, at, when: Date.now(), label: pages[page].slice(at, at + 65).trim() }
  }
  function remember(at) {
    lastAt = at
    change('pos:' + book.id, position())
    change('current:id', book.id)
    persist()
  }
  const continuous = () => get('prefs:reader:continuous') === true
  let left = 0, right = 0
  function visible() {
    const top = find('header').getBoundingClientRect().bottom + 15
    const words = prose.querySelectorAll('[data-at]')
    let lo = 0, hi = words.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (words[mid].getBoundingClientRect().bottom > top) hi = mid
      else lo = mid + 1
    }
    const node = words[lo] || words[lo - 1]
    if (node && continuous() && page !== Number(node.dataset.page)) {
      page = Number(node.dataset.page)
      pageInfo()
      if ((page <= left + 1 && left > 0) || (page >= right - 1 && right < pages.length - 1)) {
        const y = node.getBoundingClientRect().top
        renderText()
        const anchor = anchorAt(Number(node.dataset.at))
        if (anchor) window.scrollBy(0, anchor.getBoundingClientRect().top - y)
      }
    }
    return Number(node?.dataset.at || 0)
  }
  function stopScroll() {
    if (!scrollTimer) return
    clearTimeout(scrollTimer)
    scrollTimer = null
    if (book && !drawing) remember(visible())
  }
  function tick() {
    if (!book || !lastTick) return
    const now = Date.now()
    const delta = Math.min(10000, Math.max(0, Math.min(lastActive + 120000, now) - lastTick))
    lastTick = now
    elapsed += delta
    const seconds = Math.floor(elapsed / 1000)
    if (!seconds) return
    elapsed -= seconds * 1000
    const date = new Date(now - delta)
    const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(x => String(x).padStart(2, '0')).join('-')
    const key = 'activity:' + day + ':' + session
    change(key, { seconds: (get(key)?.seconds || 0) + seconds, reviews: 0 })
    persist()
  }
  function flush() {
    stopScroll()
    tick()
    lastTick = 0
    if (dirty) persist()
  }
  function note(word) {
    const key = word.normalize('NFC').toLocaleLowerCase('ro').replaceAll('ş','ș').replaceAll('ţ','ț').replace(/[’‘]/g, "'")
    return profile.meanings['word:' + key] || profile.meanings['local:' + key]
  }
  function clearSelection() {
    selected?.classList.remove('selected')
    selected = null
    meaning.hidden = true
  }
  function choose(node) {
    clearSelection()
    selected = node
    node.classList.add('selected')
    if (continuous()) {
      clearTimeout(scrollTimer)
      scrollTimer = null
      page = Number(node.dataset.page)
      pageInfo()
    }
    remember(Number(node.dataset.at))
    const word = node.textContent
    find('#answer').textContent = word + ' · ' + (note(word) || 'Connect to look up this word.')
    meaning.hidden = false
  }
  function showCompletion() {
    const complete = get('finished:' + book.id) === true
    const button = find('#finish')
    button.textContent = complete ? 'Fully read · Undo' : 'Mark as fully read'
    button.setAttribute('aria-pressed', String(complete))
  }
  find('#finish').onclick = () => {
    if (!book) return
    const key = 'finished:' + book.id
    change(key, get(key) ? null : true)
    persist()
    showCompletion()
  }
  function pageInfo() {
    find('#flow').value = continuous() ? 'continuous' : 'pages'
    find('#previous').hidden = find('#next').hidden = continuous()
    find('#page').textContent = 'Page ' + (page + 1) + ' of ' + pages.length
    find('#progress').max = pages.length
    find('#progress').value = page + 1
    find('#jump').hidden = find('#progress').hidden = pages.length < 2
    find('#number').max = pages.length
    find('#number').value = page + 1
    if (!continuous() && pages.length > 1) prose.dataset.pageSwipe = String(page)
    else delete prose.dataset.pageSwipe
    const chapter = book.contents?.findLast(c => c.page <= page)
    find('#chapters').value = String(chapter?.page ?? 0)
    find('#previous').disabled = page === 0
    find('#next').disabled = page === pages.length - 1
    find('#mark').textContent = get('mark:' + book.id) ? 'Move bookmark' : 'Bookmark'
  }
  function renderText() {
    left = right = page
    if (continuous()) {
      for (let n = 0; left > 0 && n < 6500 && page - left < 24;) n += pages[--left].length
      for (let n = 0; right + 1 < pages.length && n < 6500 && right - page < 24;) n += pages[++right].length
    }
    find('#finish').hidden = right < pages.length - 1 && continuous()
    prose.replaceChildren()
    for (let i = left; i <= right; i++) renderPage(i)
  }
  function renderPage(indexPage) {
    const text = pages[indexPage]
    for (const line of text.matchAll(/[^\n]+/g)) {
      const p = el('p')
      let index = 0
      for (const match of line[0].matchAll(token)) {
        const word = el('span')
        word.textContent = match[0]
        word.dataset.page = String(indexPage)
        word.dataset.at = String(line.index + match.index)
        if (note(match[0])) {
          word.className = 'meaning'
          word.tabIndex = 0
          word.setAttribute('role', 'button')
          word.onkeydown = event => {
            if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(word) }
          }
        }
        word.onclick = () => choose(word)
        p.append(line[0].slice(index, match.index), word)
        index = match.index + match[0].length
      }
      p.append(line[0].slice(index))
      prose.append(p)
    }
  }
  function anchorAt(at) {
    return Array.from(prose.querySelectorAll('[data-at]')).find(node =>
      Number(node.dataset.page) === page && Number(node.dataset.at) >= at)
  }
  function draw(target, at = 0, direction = 0) {
    clearTimeout(scrollTimer)
    scrollTimer = null
    drawing = true
    clearSelection()
    page = Math.max(0, Math.min(pages.length - 1, target))
    showCompletion()
    find('#title').textContent = book.title
    pageInfo()
    renderText()
    shelf.hidden = true
    article.hidden = tools.hidden = false
    find('#title').focus({ preventScroll: true })
    const anchor = (at || page > left) && Number.isSafeInteger(at) && anchorAt(at)
    window.scrollTo(0, anchor ? window.scrollY + anchor.getBoundingClientRect().top - find('header').offsetHeight - 20 : 0)
    if (direction && window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches) {
      prose.animate?.([{ opacity: .35, transform: 'translateX(' + direction * 16 + 'px)' },
        { opacity: 1, transform: 'none' }], { duration: 210, easing: 'ease-out' })
    }
    remember(anchor ? at : 0)
    requestAnimationFrame(() => requestAnimationFrame(() => { drawing = false }))
  }
  async function open(item, place) {
    try {
      if (localStorage.getItem(ownerKey) !== owner) return lock()
      const saved = await read('text:' + item.id)
      if (!saved?.length) throw Error()
      if (localStorage.getItem(ownerKey) !== owner) return lock()
      book = item
      pages = saved
      const menu = find('#chapters')
      menu.replaceChildren()
      find('#contents').hidden = !item.contents?.length
      if (item.contents?.length) {
        const chapters = item.contents[0].page === 0 ? item.contents :
          [{ page: 0, title: item.title }, ...item.contents]
        for (const chapter of chapters) {
          const option = el('option')
          option.value = String(chapter.page)
          option.textContent = chapter.title
          menu.append(option)
        }
      }
      session = crypto.randomUUID()
      lastActive = lastTick = Date.now()
      elapsed = 0
      draw(place?.page || 0, place?.at || 0)
    } catch { status.textContent = 'This download is unavailable. Reconnect and save it again.' }
  }
  function showShelf() {
    flush()
    clearSelection()
    book = pages = null
    tools.hidden = article.hidden = find('#loading').hidden = true
    shelf.hidden = false
    list.replaceChildren()
    if (!profile?.books.length) {
      find('#help').textContent = 'No books saved here yet. Reconnect, open Home and choose Save offline for a book on this device.'
      return
    }
    const recent = b => get('pos:' + b.id)?.when || 0
    const sorted = profile.books.slice().sort((a, b) => recent(b) - recent(a))
    for (const item of sorted) {
      const card = el('div'), title = el('strong'), start = el('button')
      title.lang = 'ro'
      title.textContent = item.title
      const pos = get('pos:' + item.id)
      start.textContent = get('finished:' + item.id) ? 'Fully read · Open again' : pos ? 'Continue · Page ' + (pos.page + 1) : 'Start reading'
      start.onclick = () => open(item, pos)
      card.append(title, start)
      const mark = get('mark:' + item.id)
      if (mark) {
        const jump = el('button')
        jump.textContent = 'Bookmark · Page ' + (mark.page + 1)
        jump.onclick = () => open(item, mark)
        const remove = el('button')
        remove.textContent = 'Remove bookmark'
        remove.onclick = () => {
          change('mark:' + item.id, null)
          persist()
          showShelf()
        }
        card.append(jump, remove)
      }
      list.append(card)
    }
    window.scrollTo(0, 0)
    find('h1').focus({ preventScroll: true })
  }
  function lock() {
    book = pages = profile = null
    owner = ''
    pending = {}
    prose.replaceChildren()
    find('#chapters').replaceChildren()
    find('#title').textContent = find('#answer').textContent = ''
    showShelf()
    status.textContent = 'Account changed. Reopen Noxi online.'
  }
  async function reconnect(manual = false) {
    if (reconnecting || document.hidden || (!manual && !navigator.onLine)) return
    reconnecting = true
    try {
      // Verify the live session first. Never send text, edits or account
      // credentials to an external URL or reload in an offline loop.
      const res = await fetch('/api/sync?after=9007199254740991', {
        headers: owner ? { 'x-noxi-account': encodeURIComponent(owner) } : {},
        cache: 'no-store', signal: AbortSignal.timeout(8000),
      })
      const auth = [401, 403, 409].includes(res.status) || res.redirected
      if (!auth && (!res.ok || !Array.isArray(await res.json()))) throw Error()
      flush()
      if (dirty) { lastTick = Date.now(); return }
      if (auth) {
        try {
          if (owner && localStorage.getItem(ownerKey) === owner) localStorage.removeItem(ownerKey)
        } catch { /* The online sign-in screen also clears the offline shelf. */ }
        lock()
      }
      history.replaceState(null, '', book ? '/#reader' : '/')
      location.reload()
    } catch {
      if (manual) status.textContent = 'Still offline. You can keep reading here.'
    } finally { reconnecting = false }
  }
  async function start() {
    if (location.pathname !== '/') { location.replace('/'); return }
    try {
      owner = localStorage.getItem(ownerKey)
      if (owner) {
        db = await new Promise((resolve, reject) => {
          const req = indexedDB.open('noxi-offline-v1', 1)
          req.onupgradeneeded = () => req.transaction.abort()
          req.onsuccess = () => resolve(req.result)
          req.onerror = () => reject(req.error)
        })
        const data = await read('profile')
        if (data && data.owner === owner && owner === localStorage.getItem(ownerKey)) {
          profile = data
          const out = JSON.parse(localStorage.getItem('lumi-outbox:' + owner) || '{}')
          pending = JSON.parse(localStorage.getItem(queueKey()) || '{}')
          for (const [k, item] of Object.entries(out)) {
            if ((/^(pos|mark|finished):/.test(k) || k === 'prefs:reader:size' || k === 'prefs:reader:continuous') && item.stamp > (pending[k]?.stamp || 0)) {
              delete pending[k]
              profile.progress[k] = item.data
            }
          }
          const size = get('prefs:reader:size')
          if (Number.isInteger(size) && size >= 14 && size <= 48)
            profile.style['--reading-size'] = size / 16 + 'rem'
          if (profile.haptics !== false && /iPhone/.test(navigator.userAgent)) {
            const control = el('input')
            if ('switch' in control) {
              const button = find('#mark'), label = el('label'), text = el('span')
              text.id = 'mark'
              label.className = 'markSwitch'
              control.type = 'checkbox'
              control.setAttribute('switch', '')
              control.onchange = () => {
                saveBookmark()
                control.checked = false
              }
              label.append(control, text)
              button.replaceWith(label)
            }
          }
          const root = document.documentElement
          root.dataset.theme = profile.dark ? 'dark' : 'light'
          root.dataset.contrast = profile.contrast
          for (const [name, value] of Object.entries(profile.style)) {
            if (name.startsWith('--')) root.style.setProperty(name, value)
          }
        }
      }
    } catch {
      profile = null
      status.textContent = 'Your offline storage is unavailable. Please reconnect.'
    }
    showShelf()
    window.addEventListener('online', () => reconnect())
    setInterval(() => { if (!document.hidden) tick() }, 5000)
    setInterval(() => reconnect(), 20000)
    if (navigator.onLine) void reconnect()
  }
  find('#retry').onclick = () => reconnect(true)
  find('#back').onclick = find('#shelf').onclick = showShelf
  find('#close').onclick = clearSelection
  document.addEventListener('noxi:blank-tap', () => {
    if (selected) clearSelection()
  })
  function go(target) {
    if (!book || !Number.isInteger(target) || target < 0 || target >= pages.length || target === page) return
    draw(target, 0, Math.sign(target - page))
  }
  find('#flow').onchange = e => {
    if (!book) return
    const requested = e.target.value === 'continuous'
    stopScroll()
    change('prefs:reader:continuous', requested)
    draw(page, lastAt)
  }
  find('#previous').onclick = () => go(page - 1)
  find('#next').onclick = () => go(page + 1)
  find('#chapters').onchange = e => go(Number(e.target.value))
  find('#jump').onsubmit = e => {
    e.preventDefault()
    go(Number(find('#number').value) - 1)
  }
  document.addEventListener('noxi:turn', e => {
    if (!continuous() && e.target === prose) go(page + e.detail)
  })
  function saveBookmark() {
    stopScroll()
    change('mark:' + book.id, position())
    if (persist()) {
      find('#mark').textContent = 'Move bookmark'
      find('#answer').textContent = 'Bookmark saved · Page ' + (page + 1)
      meaning.hidden = false
    }
  }
  find('#mark').onclick = saveBookmark
  for (const [id, delta] of [['#less', -1], ['#more', 1]]) {
    find(id).onclick = () => {
      const base = parseFloat(getComputedStyle(document.documentElement).fontSize)
      const size = Math.round(16 * parseFloat(getComputedStyle(prose).fontSize) / base)
      const next = Math.max(14, Math.min(48, size + delta))
      prose.style.fontSize = next / 16 + 'rem'
      change('prefs:reader:size', next)
      persist()
    }
  }
  window.addEventListener('scroll', () => {
    if (!book || drawing) return
    if (continuous()) visible()
    clearTimeout(scrollTimer)
    scrollTimer = setTimeout(stopScroll, 350)
  }, { passive: true })
  for (const event of ['pointerdown', 'keydown', 'scroll'])
    window.addEventListener(event, () => { lastActive = Date.now() }, { passive: true })
  window.addEventListener('storage', e => {
    if ((e.key === ownerKey || !e.key) && localStorage.getItem(ownerKey) !== owner) lock()
  })
  window.addEventListener('pagehide', flush)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flush()
    else if (book) lastTick = lastActive = Date.now()
  })
  void start()
})()

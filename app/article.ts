export function isPublic(url: URL) {
  const h = url.hostname.toLowerCase().replace(/\.$/, '')
  return (
    /^https?:$/.test(url.protocol) &&
    !url.username &&
    !url.password &&
    !url.port &&
    /^([a-z0-9-]+\.)+[a-z]{2,}$/.test(h) &&
    !/(^|\.)(localhost|local|internal|test|invalid|lan|home|onion|arpa|localdomain|chatgpt\.site)$/.test(
      h,
    )
  )
}
// Use the public MediaWiki extracts API when an article can't be fetched as HTML.
export async function fromBrowser(url: URL) {
  if (!isPublic(url) || url.protocol !== 'https:') throw Error()
  const settings: RequestInit = {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(11000),
  }
  const wiki = url.hostname.match(/^([a-z-]+)(?:\.m)?\.wikipedia\.org$/)
  if (wiki && url.pathname.startsWith('/wiki/')) {
    const params = new URLSearchParams({
      action: 'query',
      prop: 'extracts',
      explaintext: '1',
      format: 'json',
      redirects: '1',
      origin: '*',
      titles: decodeURIComponent(url.pathname.slice(6)).replace(/_/g, ' '),
    })
    const res = await fetch('https://' + wiki[1] + '.wikipedia.org/w/api.php?' + params, settings)
    const data = (await res.json()) as {
      query: { pages: Record<string, { title: string; extract?: string }> }
    }
    const page = Object.values(data.query.pages)[0]
    if (page?.extract?.trim())
      return { title: page.title, body: page.extract.replace(/^=+\s*(.*?)\s*=+$/gm, '$1') }
  }
  const response = await fetch(url.href, { ...settings, redirect: 'error' })
  if (!response.ok || Number(response.headers.get('content-length')) > 5500000) throw Error()
  const mime = response.headers.get('content-type') || ''
  const html = (await response.text()).slice(0, 5500000)
  if (mime.includes('text/plain')) return { title: url.hostname, body: html }
  if (!mime.includes('html')) throw Error()
  // Template contents are inert and never mounted in the live document.
  const template = document.createElement('template')
  template.innerHTML = html
  const doc = template.content
  doc
    .querySelectorAll('script,style,template,nav,footer,aside,form,header nav,iframe,noscript,svg')
    .forEach((x) => x.remove())
  const title =
    (doc.querySelector('h1') || doc.querySelector('title'))?.textContent?.trim().slice(0, 200) ||
    url.hostname
  for (const root of [doc.querySelector('article'), doc.querySelector('main'), doc]) {
    if (!root) continue
    const body = Array.from(root.querySelectorAll('h2,h3,p,blockquote,li'))
      .filter((x) => !x.querySelector('p'))
      .map((x) => x.textContent?.trim().replace(/\s+/g, ' '))
      .filter(Boolean)
      .join('\n\n')
    if (body.length >= 40) return { title, body }
  }
  throw Error()
}

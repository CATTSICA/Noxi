import { identity, json, fail } from '../common'
import { isPublic } from '../../article'
const clean = (s: string) =>
  s
    .replace(/&(#x?[a-f0-9]+|amp|nbsp|quot|apos|lt|gt|hellip|[lr]dquo|bdquo|ndash|mdash);/gi, (m, k) =>
      k[0] === '#'
        ? String.fromCodePoint(parseInt(k.slice(k[1] === 'x' ? 2 : 1), k[1] === 'x' ? 16 : 10))
        : (
            {
              amp: '&',
              lt: '<',
              gt: '>',
              nbsp: ' ',
              quot: '"',
              apos: "'",
              hellip: '…',
              ldquo: '“',
              rdquo: '”',
              bdquo: '„',
              ndash: '–',
              mdash: '—',
            } as Record<string, string>
          )[k] || m,
    )
    .replace(/\s+/g, ' ')
    .trim()
export async function POST(req: Request) {
  if (!(await identity(req))) return fail()
  try {
    let u = new URL(((await req.json()) as { url: string }).url),
      r: Response | undefined
    const signal = AbortSignal.timeout(14000)
    for (let n = 0; n < 6; n++) {
      if (!isPublic(u)) throw Error()
      r = await fetch(u.href, {
        redirect: 'manual',
        signal,
        headers: { accept: 'text/html,text/plain', 'Accept-Language': 'ro,en;q=0.5' },
      })
      if (r.status < 300 || r.status >= 400) break
      const dest = r.headers.get('location')
      if (!dest) throw Error()
      u = new URL(dest, u)
    }
    if (!r?.ok || !r.body) throw Error('Source returned ' + r?.status)
    const mime = r.headers.get('content-type') || ''
    if (!/text\/(html|plain)|application\/xhtml/.test(mime))
      return fail('This link is not a web page. Try uploading the file instead.', 422)
    const reader = r.body.getReader(),
      decoder = new TextDecoder()
    let html = '',
      bytes = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if ((bytes += value.length) > 5500000) {
        await reader.cancel()
        break
      }
      html += decoder.decode(value, { stream: true })
    }
    html += decoder.decode()
    if (mime.includes('text/plain')) return json({ title: u.hostname, body: html })
    // Return text blocks only. The original HTML is never inserted into the reader.
    let title = '',
      h1 = '',
      ignored = 0,
      main = 0,
      article = 0
    const blocks: { s: string; m: number; a: number }[] = []
    let cur: (typeof blocks)[number] | undefined
    const parse = new HTMLRewriter()
      .on('title', {
        text(t) {
          title += t.text
        },
      })
      .on('h1', {
        text(t) {
          h1 += t.text
        },
      })
      .on('article', {
        element(el) {
          article++
          el.onEndTag(() => {
            article--
          })
        },
      })
      .on('main, [role="main"]', {
        element(el) {
          main++
          el.onEndTag(() => {
            main--
          })
        },
      })
      .on('style, script, nav, form, aside, footer, noscript, template, [role="navigation"]', {
        element(el) {
          ignored++
          el.onEndTag(() => {
            ignored--
          })
        },
      })
      .on('p, h2, h3, blockquote, li, pre', {
        element(el) {
          if (ignored) return
          const line = { s: '', m: main, a: article }
          blocks.push(line)
          cur = line
          el.onEndTag(() => {
            if (cur === line) cur = undefined
          })
        },
      })
      .onDocument({
        text(t) {
          if (!ignored && cur) cur.s += t.text
        },
      })
    await parse
      .transform(new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } }))
      .arrayBuffer()
    const pick = (key: 'a' | 'm' | 's') =>
      blocks
        .filter((b) => b[key])
        .map((b) => clean(b.s))
        .filter((s) => s.length > 2)
        .join('\n\n')
    let body = pick('a')
    if (body.length < 150) body = pick('m')
    if (body.length < 150) body = pick('s')
    if (body.length < 40) throw Error('No article found')
    return json({ body, title: (clean(h1) || clean(title) || u.hostname).slice(0, 200) })
  } catch {
    return fail(
      'Couldn’t read this page. Some sites block imports or need a login. Paste the article into Text instead.',
      422,
    )
  }
}

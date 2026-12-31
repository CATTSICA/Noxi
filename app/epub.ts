import { unzipSync, strFromU8 } from 'fflate'
import type { Chapter } from './model'

export type Section = { title: string; depth: number; text: string }
type Link = { path: string; anchor: string; title: string; depth: number }
type Item = { path: string; properties: string[]; type: string }
const attr = (el: Element | undefined, key: string) => el?.getAttribute(key) || ''
const all = (root: Document | Element, tag: string) =>
  Array.from(root.getElementsByTagNameNS('*', tag))
const plain = (s: string) => s.replace(/[\s\u0000]+/gu, ' ').trim()
const label = (el?: Element) => plain(el?.textContent || '')
const xml = (s: string) => new DOMParser().parseFromString(s, 'application/xml')

// Resolve EPUB references inside the archive only. No external resources or scripts
// from the book are loaded into the reader.
function resolve(href: string, from: string) {
  if (!href || /^(?:[a-z][\w+.-]*:|\/\/)/i.test(href.trim())) return null
  try {
    const url = new URL(
      href,
      'https://book.invalid/' + from.split('/').map(encodeURIComponent).join('/'),
    )
    if (url.origin !== 'https://book.invalid') return null
    return {
      path: decodeURIComponent(url.pathname.slice(1)),
      anchor: decodeURIComponent(url.hash.slice(1)),
    }
  } catch {
    return null
  }
}

function markup(raw: string) {
  const doc = xml(raw)
  if (!all(doc, 'parsererror').length) return doc.documentElement
  // Older exports often contain HTML entities or unclosed tags. Template
  // contents stay inert, even for HTML that isn't well-formed XHTML.
  const template = document.createElement('template')
  template.innerHTML = '<div>' + raw + '</div>'
  return template.content.firstElementChild!
}

function description(el?: Element) {
  if (!el) return ''
  const raw = el.textContent || ''
  const root = el.children.length ? el : markup('<div>' + raw + '</div>')
  root.querySelectorAll('script,style').forEach((e) => e.remove())
  root.querySelectorAll('p,br,div').forEach((e) => e.after('\n'))
  return (root.textContent || '').split('\n').map(plain).filter(Boolean).join('\n').slice(0, 3000)
}

function contents(root: Element, path: string, ncx: boolean) {
  const links: Link[] = []
  const navs = all(root, 'nav')
  const toc = ncx
    ? all(root, 'navMap')[0]
    : navs.find(
        (el) =>
          attr(el, 'epub:type').split(/\s+/).includes('toc') || attr(el, 'role') === 'doc-toc',
      ) || navs[0]
  if (!toc) return links
  for (const element of all(toc, ncx ? 'navPoint' : 'a')) {
    const href = ncx ? attr(all(element, 'content')[0], 'src') : attr(element, 'href')
    const title = ncx ? label(all(element, 'navLabel')[0]) : label(element)
    const target = resolve(href, path)
    if (!target || !title) continue
    let depth = ncx ? 0 : -1
    for (
      let parent = element.parentElement;
      parent && parent !== toc;
      parent = parent.parentElement
    )
      if (parent.localName === (ncx ? 'navPoint' : 'li')) depth++
    links.push({ ...target, title: title.slice(0, 300), depth: Math.max(0, Math.min(20, depth)) })
  }
  return links
}

// Emit each text node once, including inline spans and unwrapped paragraphs.
// Recording anchors as we go preserves several chapters in one XHTML file.
function extract(root: Element, links: Link[]) {
  const chunks: { text: string; link?: Link }[] = []
  const anchors = new Map(links.map((l) => [l.anchor, l]))
  let active = anchors.get('')
  let buffer = ''
  const blocks = new Set([
    'div',
    'p',
    'section',
    'article',
    'li',
    'blockquote',
    'br',
    'hr',
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'tr',
    'td',
    'dt',
    'dd',
    'pre',
    'header',
    'footer',
    'figcaption',
  ])
  function flush() {
    const text = plain(buffer)
    if (text) chunks.push({ text, link: active })
    buffer = ''
  }
  function visit(node: Node) {
    if (node.nodeType === 3 || node.nodeType === 4) {
      buffer += node.nodeValue
      return
    }
    if (node.nodeType !== 1) return
    const el = node as Element
    if (
      [
        'head',
        'script',
        'style',
        'nav',
        'svg',
        'iframe',
        'object',
        'noscript',
        'template',
      ].includes(el.localName) ||
      el.hasAttribute('hidden') ||
      attr(el, 'aria-hidden') === 'true'
    )
      return
    const id = attr(el, 'id') || attr(el, 'xml:id') || attr(el, 'name')
    const link = id ? anchors.get(id) : undefined
    const block = blocks.has(el.localName)
    if (block || link) flush()
    if (link) active = link
    for (const child of Array.from(el.childNodes)) visit(child)
    if (block) flush()
  }
  visit(all(root, 'body')[0] || root)
  flush()
  return chunks
}

export function assemble(sections: Section[]) {
  const chapters: Chapter[] = []
  let body = ''
  for (const section of sections) {
    const text = section.text
      .replace(/\r\n?/g, '\n')
      .replace(/\n\s*\n/g, '\n\n')
      .replace(/\u0000/g, '')
      .trim()
    if (!text) continue
    if (body) body += '\n\n'
    chapters.push({ title: section.title, at: body.length, depth: section.depth })
    body += text
  }
  return { body, chapters }
}

export function readEpub(archive: Uint8Array) {
  let size = 0
  const docs = unzipSync(archive, {
    filter: (f) => {
      if (!/\.(?:xml|opf|ncx|x?html?|xht|svg)$/i.test(f.name)) return false
      size += f.originalSize
      if (size > 24000000)
        throw Error('This EPUB has too much uncompressed content. Import a smaller book.')
      return true
    },
  })
  const raw = (key: string) => (Object.hasOwn(docs, key) ? strFromU8(docs[key]) : '')
  const container = xml(raw('META-INF/container.xml'))
  const rootfiles = all(container, 'rootfile')
  const rootfile =
    rootfiles.find((r) => attr(r, 'media-type') === 'application/oebps-package+xml') || rootfiles[0]
  const location = attr(rootfile, 'full-path')
  const path = raw(location) ? location : resolve(location, '')?.path || ''
  if (!path || !raw(path)) throw Error('The EPUB package is missing or damaged.')
  const opf = xml(raw(path))
  const meta = all(opf, 'metadata')[0] || opf.documentElement
  const spine = all(opf, 'spine')[0]
  if (!spine) throw Error('The EPUB package has no reading order.')
  const items = new Map<string, Item>()
  for (const el of all(opf, 'item')) {
    const target = resolve(attr(el, 'href'), path)
    if (target)
      items.set(attr(el, 'id'), {
        path: target.path,
        properties: attr(el, 'properties').split(/\s+/),
        type: attr(el, 'media-type'),
      })
  }
  const manifest = [...items.values()]
  const metadata = all(meta, 'meta')
  const creators = all(meta, 'creator')
  const authors = creators.filter((el) => {
    const role =
      attr(el, 'opf:role') ||
      label(
        metadata.find(
          (m) => attr(m, 'property') === 'role' && attr(m, 'refines') === '#' + attr(el, 'id'),
        ),
      )
    return !role || role === 'aut' || role === 'author'
  })
  const titles = all(meta, 'title')
  const mainTitle = metadata.find(
    (m) => attr(m, 'property') === 'title-type' && label(m) === 'main',
  )
  const title = label(
    titles.find((t) => attr(mainTitle, 'refines') === '#' + attr(t, 'id')) || titles[0],
  ).slice(0, 200)
  const author = [...new Set((authors.length ? authors : creators).map(label).filter(Boolean))]
    .join(', ')
    .slice(0, 500)
  const summary = description(all(meta, 'description')[0])
  const nav = manifest.find((m) => m.properties.includes('nav'))
  const ncx = items.get(attr(spine, 'toc')) || manifest.find((m) => m.type.includes('ncx'))
  let toc = nav ? contents(markup(raw(nav.path)), nav.path, false) : []
  if (!toc.length && ncx) toc = contents(markup(raw(ncx.path)), ncx.path, true)
  const order = all(spine, 'itemref')
    .map((e) => items.get(attr(e, 'idref')))
    .filter((item): item is Item => !!item && item !== nav)
  // Some simple EPUBs use headings without a separate navigation document.
  const sections: Section[] = []
  let last: Link | undefined
  let length = 0
  for (const item of order) {
    const content = raw(item.path)
    if (!content) continue
    const root = markup(content)
    const links = toc.filter((l) => l.path === item.path)
    if (!toc.length) {
      const headings = Array.from(root.querySelectorAll('h1,h2')).filter((h) => label(h))
      const nested = headings.some((h) => h.localName === 'h1')
      if (headings.length > 1)
        headings.forEach((h, i) => {
          const anchor = 'lumi-heading-' + i
          h.setAttribute('id', anchor)
          links.push({
            path: item.path,
            anchor,
            title: label(h),
            depth: nested && h.localName === 'h2' ? 1 : 0,
          })
        })
    }
    const chunks = extract(root, links)
    if (!chunks.length) continue
    const heading = label(root.querySelector('h1,h2,h3') || undefined)
    const fallback = heading || label(all(root, 'title')[0]) || 'Chapter ' + (sections.length + 1)
    // Text before the first referenced anchor belongs to the opening section.
    const first = chunks.find((c) => c.link)?.link || links[0]
    for (const chunk of chunks) {
      const link = chunk.link || first
      if (
        !sections.length ||
        (link && link !== last) ||
        (!link && chunk === chunks[0] && (!toc.length || heading))
      ) {
        sections.push({
          title: (link?.title || fallback).slice(0, 300),
          depth: link?.depth || 0,
          text: '',
        })
      }
      last = link
      const section = sections[sections.length - 1]
      section.text += (section.text ? '\n\n' : '') + chunk.text
      length += chunk.text.length
      if (length > 4000000) throw Error('Choose a book with up to 4 million characters.')
    }
  }
  if (!sections.length)
    throw Error('No readable text found. Choose a DRM-free EPUB with a text layer.')

  const coverId = attr(
    metadata.find((m) => attr(m, 'name').toLowerCase() === 'cover'),
    'content',
  )
  const guide = all(opf, 'reference').find((e) => attr(e, 'type') === 'cover')
  const firstPath = order[0]?.path
  const wrapper = firstPath && raw(firstPath) ? markup(raw(firstPath)) : undefined
  const firstPageArt = wrapper && !label(all(wrapper, 'body')[0] || wrapper) ? firstPath : undefined
  const candidates = [
    manifest.find((m) => m.properties.includes('cover-image'))?.path,
    items.get(coverId)?.path,
    resolve(attr(guide, 'href'), path)?.path,
    items.get('cover')?.path,
    manifest.find((m) => m.type.startsWith('image/') && /cover/i.test(m.path))?.path,
    firstPageArt,
  ]
  let cover: File | undefined
  for (const candidate of new Set(candidates)) {
    if (!candidate) continue
    let key = candidate
    if (raw(key)) {
      const root = markup(raw(key))
      // A cover may be an XHTML wrapper around a raster image or SVG.
      const img = root.querySelector('img,image') || undefined
      const src = attr(img, 'src') || attr(img, 'href') || attr(img, 'xlink:href')
      const target = resolve(src, key)
      if (target) key = target.path
      else if (root.localName !== 'svg') continue
    }
    const type = manifest.find((m) => m.path === key)?.type || ''
    const mime =
      type ||
      (
        { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' } as Record<
          string,
          string
        >
      )[key.split('.').pop()!.toLowerCase()]
    if (!/^image\/(?:jpe?g|png|webp|gif|avif|svg\+xml)$/i.test(mime)) continue
    let image
    try {
      image = unzipSync(archive, { filter: (f) => f.name === key && f.originalSize <= 30000000 })[
        key
      ]
    } catch {
      // A damaged cover should not prevent importing readable text.
      continue
    }
    if (image?.length) {
      cover = new File([new Uint8Array(image)], key.split('/').pop()!, { type: mime })
      break
    }
  }
  return { title, author, description: summary, sections, cover }
}

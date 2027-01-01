import { env } from 'cloudflare:workers'
import { identity, json, fail, upsert } from '../common'
import { validChapters, type Book, type Chapter } from '../../model'
const validId = (id: string) => /^[a-f0-9-]{36}$/.test(id)
function objectKey(owner: string, id: string, cover?: string) {
  return 'library/' + encodeURIComponent(owner) + '/' + id + (cover ? '.' + cover + '.jpg' : '.txt')
}
export async function GET(req: Request) {
  const owner = await identity(req)
  if (!owner) return fail()
  const expected = req.headers.get('x-noxi-account')
  if (expected && expected !== encodeURIComponent(owner)) return fail('Account changed. Reopen Noxi.', 409)
  const params = new URL(req.url).searchParams
  const id = params.get('id') || ''
  const cover = params.get('cover') || undefined
  if (!validId(id) || (cover && !validId(cover))) return fail('Invalid text.', 400)
  const file = await env.BUCKET!.get(objectKey(owner, id, cover))
  return file
    ? new Response(file.body as unknown as BodyInit, {
        headers: {
          'Content-Type': cover ? 'image/jpeg' : 'text/plain; charset=utf-8',
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'private, no-store',
        },
      })
    : fail('Text unavailable. Refresh to try again.', 404)
}
function jpeg(value: string) {
  const prefix = 'data:image/jpeg;base64,'
  if (typeof value !== 'string' || value.length > 800000 || !value.startsWith(prefix)) return null
  try {
    const raw = atob(value.slice(prefix.length))
    if (!raw.startsWith('\xff\xd8\xff') || !raw.endsWith('\xff\xd9')) return null
    return Uint8Array.from(raw, (c) => c.charCodeAt(0))
  } catch {
    return null
  }
}
export async function POST(req: Request) {
  const owner = await identity(req)
  if (!owner) return fail()
  const {
    title,
    body,
    kind,
    remove,
    editId,
    description = '',
    author,
    chapters,
    photo,
    version,
  } = (await req.json()) as {
    title: string
    body: string
    kind: string
    remove?: string
    editId?: string
    description?: string
    author?: string
    chapters?: Chapter[]
    photo?: string | null
    version?: number
  }
  const target = remove || editId
  if (target && !validId(target)) return fail('Invalid text.', 400)
  const id = target || crypto.randomUUID()
  const record = target
    ? await env
        .DB!.prepare('SELECT data,stamp FROM records WHERE owner=? AND k=?')
        .bind(owner, 'book:' + id)
        .first<{ data: string; stamp: number }>()
    : null
  const previous: Book | null = record ? JSON.parse(record.data) : null
  const stamp = Math.max(Date.now(), (record?.stamp || 0) + 1)
  if (remove) {
    await env.DB!.batch(
      ['book', 'pos', 'mark', 'note', 'shelf', 'finished'].map((k) => upsert(owner, k + ':' + id, null, stamp)),
    )
    await env.BUCKET!.delete(objectKey(owner, id))
    if (previous?.cover) await env.BUCKET!.delete(objectKey(owner, id, previous.cover))
    return json({ ok: true })
  }
  if (editId && (!previous || version !== (previous.updated || previous.created)))
    return fail('This text changed on another device. Reopen it and try again.', 409)
  if (
    typeof title !== 'string' ||
    !title.trim() ||
    (author !== undefined && (typeof author !== 'string' || author.length > 500)) ||
    typeof description !== 'string' ||
    description.length > 3000
  )
    return fail('Check the title, author and description.', 400)
  if (
    !editId &&
    (typeof body !== 'string' ||
      !body.trim() ||
      body.length > 4000000 ||
      !['PDF', 'Text', 'Website', 'EPUB'].includes(kind))
  )
    return fail('Choose a title and a text of up to 4 million characters.', 400)
  const book: Book = {
    ...(previous || { id, kind, created: stamp }),
    title: title.trim().slice(0, 200),
    description: description.trim(),
    updated: stamp,
  }
  if (author !== undefined) book.author = author.trim()
  if (!editId && chapters !== undefined) {
    if (kind !== 'EPUB' || !validChapters(chapters, body.length))
      return fail('Invalid chapter list. Please reimport this EPUB.', 400)
    book.chapters = chapters.map(({ title, at, depth }) => ({ title, at, depth }))
    if (new TextEncoder().encode(JSON.stringify(book)).length > 1500000)
      return fail('This table of contents is too large to save.', 422)
  }
  let added: string | undefined
  if (photo === null) delete book.cover
  else if (photo !== undefined) {
    const data = jpeg(photo)
    if (!data) return fail('Choose another cover image.', 400)
    book.cover = crypto.randomUUID()
    added = objectKey(owner, id, book.cover)
    await env.BUCKET!.put(added, data)
  }
  try {
    if (record) {
      // A metadata edit must neither overwrite newer changes nor restore a deleted book.
      const saved = await env
        .DB!.prepare(
          'INSERT OR REPLACE INTO records(owner,k,data,stamp) SELECT owner,k,?,? FROM records WHERE owner=? AND k=? AND stamp=?',
        )
        .bind(JSON.stringify(book), stamp, owner, 'book:' + id, record.stamp)
        .run()
      if (!saved.meta.changes) {
        if (added) await env.BUCKET!.delete(added)
        return fail('The text changed. Please reopen it.', 409)
      }
    } else {
      await env.BUCKET!.put(objectKey(owner, id), body)
      await upsert(owner, 'book:' + id, book, stamp).run()
    }
  } catch (e) {
    if (added) await env.BUCKET!.delete(added)
    if (!record) await env.BUCKET!.delete(objectKey(owner, id))
    throw e
  }
  if (previous?.cover && previous.cover !== book.cover)
    await env.BUCKET!.delete(objectKey(owner, id, previous.cover))
  return json(book)
}

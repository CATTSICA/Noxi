import { env } from 'cloudflare:workers'
import { identity, json, fail, upsert } from '../common'
function objectKey(owner: string, id: string) {
  return 'library/' + encodeURIComponent(owner) + '/' + id + '.txt'
}
export async function GET(req: Request) {
  const owner = await identity(req)
  if (!owner) return fail()
  const id = new URL(req.url).searchParams.get('id') || ''
  if (!/^[a-f0-9-]{36}$/.test(id)) return fail('Invalid text.', 400)
  const file = await env.BUCKET!.get(objectKey(owner, id))
  return file
    ? new Response(file.body as unknown as BodyInit, {
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'private, max-age=86400, immutable',
        },
      })
    : fail('Text unavailable. Refresh to try again.', 404)
}
export async function POST(req: Request) {
  const owner = await identity(req)
  if (!owner) return fail()
  const { title, body, kind, remove } = (await req.json()) as Record<string, string>
  if (remove && /^[a-f0-9-]{36}$/.test(remove)) {
    await env.DB!.batch(
      ['book', 'pos', 'mark', 'note', 'shelf'].map((k) =>
        upsert(owner, k + ':' + remove, null, Date.now()),
      ),
    )
    await env.BUCKET!.delete(objectKey(owner, remove))
    return json({ ok: true })
  }
  if (
    typeof body !== 'string' ||
    !body.trim() ||
    body.length > 4000000 ||
    !title?.trim() ||
    !['PDF', 'Text', 'Website', 'EPUB'].includes(kind)
  )
    return fail('Choose a title and a text of up to 4 million characters.', 400)
  const book = { id: crypto.randomUUID(), title: title.slice(0, 200), kind, created: Date.now() }
  await env.BUCKET!.put(objectKey(owner, book.id), body)
  await upsert(owner, 'book:' + book.id, book, book.created).run()
  return json(book)
}

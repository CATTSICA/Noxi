import { validOrder, tabs, defaultWidgets } from '../../customise'
import { validDisplayChange } from '../../account-display'
import { env } from 'cloudflare:workers'
import { identity, fail, json, upsert } from '../common'
export async function GET(req: Request) {
  const owner = await identity(req)
  if (!owner) return fail()
  const expected = req.headers.get('x-noxi-account')
  if (expected && expected !== encodeURIComponent(owner)) return fail('Account changed. Reopen Noxi.', 409)
  const cursor = Number(new URL(req.url).searchParams.get('after')) || 0
  const { results } = await env
    .DB!.prepare(
      'SELECT k,data,rev,stamp FROM records WHERE owner=? AND rev>? ORDER BY rev LIMIT 150',
    )
    .bind(owner, cursor)
    .all()
  return json(results)
}
export async function POST(req: Request) {
  const owner = await identity(req)
  if (!owner) return fail()
  const expected = req.headers.get('x-noxi-account')
  if (expected && expected !== encodeURIComponent(owner)) return fail('Account changed. Reopen Noxi.', 409)
  const rows = (await req.json()) as { k: string; data: unknown; stamp: number }[]
  if (
    !Array.isArray(rows) ||
    rows.length > 50 ||
    !rows.length ||
    rows.some(
      (r) =>
        typeof r.k !== 'string' ||
        !/^(word|ignored|seen|xp|pos|note|mark|finished|current|activity|example|memo|trail|prefs|folder|shelf):/.test(
          r.k,
        ) ||
        (r.k.startsWith('memo:') && r.data !== null &&
          (typeof r.data !== 'string' || r.data.length > 8000)) ||
        (r.k.startsWith('trail:') && r.data !== null && !validTrail(r.data)) ||
        (r.k.startsWith('example:') && r.data !== null && !validExample(r.data)) ||
        (r.k.startsWith('finished:') &&
          (!/^finished:(?:cluj|[a-f0-9-]{36})$/.test(r.k) || (r.data !== true && r.data !== null))) ||
        (r.k.startsWith('ignored:') &&
          r.data !== null &&
          (typeof r.data !== 'string' || !r.data.trim())) ||
        !validDisplayChange(r.k, r.data) ||
        (r.k === 'prefs:tabs' && r.data !== null && !validOrder(r.data, tabs)) ||
        (r.k === 'prefs:home' && r.data !== null && !validOrder(r.data, defaultWidgets, true)) ||
        (r.k === 'prefs:haptics' && r.data !== null && typeof r.data !== 'boolean') ||
        (r.k === 'prefs:parallelLayout' && r.data !== null && r.data !== 'stacked' && r.data !== 'columns') ||
        r.k.length > 5000 ||
        typeof r.stamp !== 'number' ||
        JSON.stringify(r.data)?.length > 100000 ||
        r.data === undefined,
    )
  )
    return fail('Invalid update', 400)
  await env.DB!.batch(rows.map((r) => upsert(owner, r.k, r.data, r.stamp)))
  return json({ ok: true })
}

function validTrail(data: unknown) {
  const row = data as { book?: unknown; hits?: unknown }
  return typeof row.book === 'string' && Array.isArray(row.hits) &&
    row.hits.every(hit => Array.isArray(hit) && hit.length === 2 &&
      Number.isSafeInteger(hit[0]) && hit[0] >= 0 && typeof hit[1] === 'string')
}
function validExample(data: unknown) {
  const row = data as Record<string, unknown>
  return ['text','en','context','book'].every(k => typeof row[k] === 'string') &&
    (row.contextAt === undefined || Number.isSafeInteger(row.contextAt))
}

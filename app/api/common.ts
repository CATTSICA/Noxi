import { getChatGPTUser } from '../chatgpt-auth'
import { env } from 'cloudflare:workers'
export const identity = async (req: Request) => {
  if (
    req.method !== 'GET' &&
    ((!req.headers.has('x-noxi') && !req.headers.has('x-lumi')) ||
      req.headers.get('sec-fetch-site') === 'cross-site')
  )
    return null
  const user = await getChatGPTUser()
  return user?.userId || (process.env.NODE_ENV === 'development' ? 'preview' : null)
}
export const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })
export const fail = (error = 'Please sign in again.', status = 401) => json({ error }, status)
export const upsert = (owner: string, key: string, data: unknown, time: number) =>
  env
    .DB!.prepare(
      'INSERT OR REPLACE INTO records(owner,k,data,stamp) SELECT ?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM records WHERE owner=? AND k=? AND stamp>?)',
    )
    .bind(owner, key, JSON.stringify(data), time, owner, key, time)

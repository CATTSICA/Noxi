import { env } from 'cloudflare:workers'
import { identity, fail, json } from '../common'
import { quotaError, unavailable } from '../../translation'
import { meteredLookup } from '../usage/meter'

export async function POST(req: Request) {
  const owner = await identity(req)
  if (!owner) return fail()
  const { q, reverse } = (await req.json()) as { q: string; reverse?: boolean }
  if (typeof q !== 'string' || !q.trim() || new TextEncoder().encode(q).length > 500)
    return fail('Choose a shorter selection.', 422)
  try {
    return json(await meteredLookup(env.DB, owner, q, reverse === true))
  } catch (error) {
    if ((error as Error).message === quotaError) return fail(quotaError, 429)
    if ((error as Error).message === unavailable) return fail(unavailable, 503)
    // The provider may be unreachable from this worker. Keep the existing browser path.
    return json({ useBrowser: true })
  }
}

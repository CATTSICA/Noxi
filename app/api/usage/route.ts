import { env } from 'cloudflare:workers'
import { identity, fail, json } from '../common'
import { browserEvent, recordUsage } from './meter'

// The existing fallback can contact MyMemory directly in the browser.
export async function POST(req: Request) {
  const owner = await identity(req)
  if (!owner) return fail()
  const event = browserEvent(await req.json().catch(() => null))
  if (!event) return fail('Invalid usage event.', 400)
  try {
    await recordUsage(env.DB!, owner, event)
    return json({ ok: true })
  } catch {
    return fail('Could not record usage.', 503)
  }
}

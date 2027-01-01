import { timingSafeEqual } from 'node:crypto'
import { env } from 'cloudflare:workers'
import { runReminderCheck } from '../service'

// Optional alternative for a host without Workers Cron Triggers. This is
// disabled by default and never accepts a recipient, endpoint or message.
export async function POST(request: Request) {
  const token = env.NOXI_REMINDER_TOKEN
  if (!token || token.length < 32) return new Response(null, { status: 404 })
  const encode = new TextEncoder()
  const expected = encode.encode('Bearer ' + token)
  const actual = encode.encode(request.headers.get('authorization') || '')
  if (new URL(request.url).protocol !== 'https:' ||
      actual.length !== expected.length || !timingSafeEqual(actual, expected))
    return new Response(null, { status: 403 })
  if (!env.DB || !env.BUCKET) return new Response(null, { status: 503 })
  await runReminderCheck(env.DB, env.BUCKET, 'tick')
  return new Response(null, { status: 204 })
}

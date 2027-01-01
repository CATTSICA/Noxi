import { env } from 'cloudflare:workers'
import { identity, json, fail } from '../common'
import { configure, deviceID, schedulerActive, settings } from './service'
import { signingKeys } from './push'

async function account(req: Request) {
  const owner = await identity(req)
  if (!owner || req.headers.get('x-noxi-account') !== encodeURIComponent(owner)) return null
  return owner
}
export async function GET(req: Request) {
  const owner = await account(req)
  if (!owner) return fail()
  const device = new URL(req.url).searchParams.get('device')
  if (!deviceID(device)) return fail('Invalid device.', 400)
  try {
    const config = await settings(env.DB!, owner, device)
    const { publicKey } = await signingKeys(env.BUCKET!)
    return json({ config, publicKey, active: await schedulerActive(env.DB!) })
  } catch { return fail('Reminder storage is unavailable.', 503) }
}
export async function POST(req: Request) {
  const owner = await account(req)
  if (!owner) return fail()
  const data = await req.json().catch(() => null) as Record<string, unknown> | null
  try {
    if (!data || !await configure(env.DB!, owner, data)) return fail('Check this device and reminder time.', 400)
    return json({ ok: true })
  } catch { return fail('Could not update reminders on this device.', 503) }
}

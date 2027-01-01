import { env } from 'cloudflare:workers'
import { identity, fail, json } from '../common'
import { storageReport } from './storage'

export async function GET(req: Request) {
  const owner = await identity(req)
  if (!owner) return fail()
  return json(await storageReport(env.DB, env.BUCKET, owner))
}

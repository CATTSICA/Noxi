import { post } from './model'
import { usualTime } from './reminder-time'

const deviceKey = 'noxi-push-device-v1'
type Device = { owner: string; id: string }
export type Reminder = { time: string; zone: string; checked: number; failed: number }
export type Setup = {
  active: boolean
  registration: ServiceWorkerRegistration
  device: string
  config: Reminder | null
  key: Uint8Array<ArrayBuffer>
  subscription: PushSubscription | null
}

function previous(): Device | null {
  try { return JSON.parse(localStorage.getItem(deviceKey) || 'null') as Device | null }
  catch { return null }
}
export async function releaseDevice(currentOwner: string) {
  const prior = previous()
  if (!prior || prior.owner === currentOwner) return
  const reg = await navigator.serviceWorker.getRegistration('/')
  const subscription = await reg?.pushManager?.getSubscription()
  if (subscription && !await subscription.unsubscribe()) throw Error('Could not reset notifications')
  if (previous()?.id === prior.id) localStorage.removeItem(deviceKey)
}
export class ReminderUnavailable extends Error {
  constructor() {
    super('The server can’t provide streak alerts right now. You can still add a daily calendar reminder below.')
  }
}

export async function prepareReminders(owner: string): Promise<Setup> {
  await releaseDevice(owner)
  let device = previous()?.id
  if (!device) {
    device = crypto.randomUUID()
    localStorage.setItem(deviceKey, JSON.stringify({ owner, id: device }))
  }
  const registration = await navigator.serviceWorker.ready
  const subscription = await registration.pushManager.getSubscription()
  const res = await fetch('/api/reminders?device=' + device, {
    headers: { 'x-noxi-account': encodeURIComponent(owner) }, cache: 'no-store', signal: AbortSignal.timeout(12000),
  })
  if (res.status === 503) throw new ReminderUnavailable()
  if (!res.ok) throw Error()
  const { config, publicKey, active } = await res.json() as { config: Reminder | null; publicKey: string; active: boolean }
  const chars = publicKey.replaceAll('-', '+').replaceAll('_', '/')
  const key = Uint8Array.from(atob(chars.padEnd(Math.ceil(chars.length / 4) * 4, '=')), c => c.charCodeAt(0))
  if (key.length !== 65) throw Error()
  return { registration, device, config, key, subscription, active }
}
export async function enable(owner: string, setup: Setup, time = usualTime) {
  // Keep the first subscription request directly inside the tap gesture.
  const subscription = setup.subscription || await setup.registration.pushManager.subscribe({
    userVisibleOnly: true, applicationServerKey: setup.key,
  })
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  try {
    await post('reminders', { action: 'enable', device: setup.device, time, zone, endpoint: subscription.endpoint }, 12000, owner)
  } catch (error) {
    if (!setup.subscription) await subscription.unsubscribe().catch(() => false)
    throw error
  }
  return { ...setup, subscription, config: { time, zone, checked: setup.config?.checked || 0, failed: 0 } }
}
export async function disable(owner: string, setup: Setup) {
  await post('reminders', { action: 'disable', device: setup.device }, 12000, owner)
  await setup.subscription?.unsubscribe().catch(() => false)
  return { ...setup, subscription: null, config: null }
}

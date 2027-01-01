// Payload-free Web Push. All notification copy is in the service worker.
// Keep signing material outside the user library, exports and sync stream.
const keyPath = 'private/noxi-web-push-v1.json'
const algorithm = { name: 'ECDSA', namedCurve: 'P-256' }
const bytes = new TextEncoder()
function base64(input: Uint8Array) {
  return btoa(String.fromCharCode(...input)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}
type Keys = { publicKey: string; privateKey: JsonWebKey }
export async function signingKeys(bucket: R2Bucket): Promise<Keys> {
  const stored = await bucket.get(keyPath)
  if (stored) return stored.json<Keys>()
  const keys = await crypto.subtle.generateKey(algorithm, true, ['sign', 'verify']) as CryptoKeyPair
  const pair = {
    publicKey: base64(new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey))),
    privateKey: await crypto.subtle.exportKey('jwk', keys.privateKey),
  }
  // Two first-time visitors may arrive together. Only the winning pair is used.
  const created = await bucket.put(keyPath, JSON.stringify(pair), {
    onlyIf: new Headers({ 'If-None-Match': '*' }),
  })
  if (created) return pair
  const winner = await bucket.get(keyPath)
  if (!winner) throw Error('Signing key unavailable')
  return winner.json<Keys>()
}
export function pushAddress(value: unknown) {
  if (typeof value !== 'string' || value.length > 3072) return null
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) return null
    const host = url.hostname
    if (host === 'web.push.apple.com' && /^\/[A-Za-z0-9._~:=-]{8,}$/.test(url.pathname)) return url
    if (host === 'fcm.googleapis.com' && /^\/(?:fcm|wp)\/send\/[A-Za-z0-9:_-]+$/.test(url.pathname)) return url
    if (host === 'updates.push.services.mozilla.com' && /^\/wpush\/v[12]\/[A-Za-z0-9_-]+$/.test(url.pathname)) return url
    if (/^[a-z0-9-]+\.notify\.windows\.com$/.test(host) && url.pathname === '/w/') return url
  } catch { /* Invalid or unsupported address */ }
  return null
}

export async function sendPush(endpoint: string, keys: Keys, ttl: number) {
  const url = pushAddress(endpoint)
  if (!url) throw Error('Unsupported push provider')
  const encode = (obj: object) => base64(bytes.encode(JSON.stringify(obj)))
  const claims = {
    aud: url.origin, exp: Math.floor(Date.now() / 1000) + 3600,
    sub: 'https://lumi-lectura-r7v2.awakemap2048.chatgpt.site/',
  }
  const token = encode({ typ: 'JWT', alg: 'ES256' }) + '.' + encode(claims)
  const key = await crypto.subtle.importKey('jwk', keys.privateKey, algorithm, false, ['sign'])
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, bytes.encode(token))
  const jwt = token + '.' + base64(new Uint8Array(signature))
  const response = await fetch(url.href, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
    headers: {
      Authorization: 'vapid t=' + jwt + ', k=' + keys.publicKey,
      TTL: String(ttl), Urgency: 'normal', Topic: 'noxi-study',
    },
    body: new Uint8Array(0),
  })
  return response.status
}

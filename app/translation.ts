import { canonicalText } from './story'

export type Translation = { answer: string; expires: number }
export const lifetime = 90 * 86400000
export const quotaError = 'Daily limit reached'
export const unavailable = 'Translation unavailable. Try again or enter your own translation.'

export function translationKey(q: string, reverse: boolean) {
  return (reverse ? 'v1:en-ro:' : 'v1:ro-en:') + canonicalText(q)
}

// The persistent cache needs an equality key, not another copy of the source passage.
export async function digest(key: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('')
}

export function validAnswer(answer: unknown): answer is string {
  return (
    typeof answer === 'string' &&
    !!answer.trim() &&
    answer.length <= 8000 &&
    !/MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(answer)
  )
}

export async function requestTranslation(q: string, reverse: boolean): Promise<Translation> {
  const response = await fetch(
    'https://api.mymemory.translated.net/get?' +
      new URLSearchParams({ q, langpair: reverse ? 'en|ro' : 'ro|en' }),
    { referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(9000) },
  )
  if (response.status === 429) throw new Error(quotaError)
  const data = (await response.json()) as {
    responseStatus: number
    quotaFinished?: boolean
    responseData?: { translatedText?: string }
  }
  if (data.quotaFinished || Number(data.responseStatus) === 429) throw new Error(quotaError)
  const raw = data.responseData?.translatedText
  if (!response.ok || Number(data.responseStatus) !== 200 || !validAnswer(raw))
    throw new Error(unavailable)
  const answer = raw
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .trim()
  return { answer, expires: Date.now() + lifetime }
}

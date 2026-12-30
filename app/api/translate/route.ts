import { identity, fail, json } from '../common'
export async function POST(req: Request) {
  if (!(await identity(req))) return fail()
  const { q, reverse } = (await req.json()) as { q: string; reverse?: boolean }
  if (typeof q !== 'string' || new TextEncoder().encode(q).length > 500)
    return fail('Choose a shorter selection.', 422)
  try {
    const r = await fetch(
      'https://api.mymemory.translated.net/get?' +
        new URLSearchParams({ q, langpair: reverse === true ? 'en|ro' : 'ro|en' }),
      { signal: AbortSignal.timeout(9000) },
    )
    if (!r.ok) throw Error()
    const data = (await r.json()) as {
      responseStatus: number
      responseData?: { translatedText: string }
    }
    if (Number(data.responseStatus) !== 200 || !data.responseData?.translatedText) throw Error()
    return json({ answer: data.responseData.translatedText })
  } catch {
    return fail('Translation unavailable. Try again or enter your own translation.', 503)
  }
}

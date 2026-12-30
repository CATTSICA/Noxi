type Clip = { blob: Blob; speaker?: string; url?: string }
type Index = Record<string, [string, string]>
type Job = { resolve: (clip: Clip) => void; reject: () => void }
export type SoundState = { phase: 'loading' | 'playing' | 'done' | 'error'; label: string; url?: string }
type Report = (state: SoundState | null) => void
let player: HTMLAudioElement | undefined
let current: AbortController | undefined
let index: Promise<Index> | undefined
const history = new Map<string, Clip>()
let engine: Worker | undefined
let count = 0
let loaded = false
const jobs = new Map<number, Job>()
function reset() {
  engine?.terminate()
  engine = undefined
  loaded = false
  for (const job of jobs.values()) job.reject()
  jobs.clear()
}
function wav(samples: Float32Array) {
  const data = new ArrayBuffer(44 + 2 * samples.length)
  const v = new DataView(data)
  const str = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i))
  }
  str(0, 'RIFF')
  v.setUint32(4, data.byteLength - 8, true)
  str(8, 'WAVEfmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 1, true)
  v.setUint32(24, 22050, true)
  v.setUint32(28, 44100, true)
  v.setUint16(32, 2, true)
  v.setUint16(34, 16, true)
  str(36, 'data')
  v.setUint32(40, samples.length * 2, true)
  samples.forEach((s, i) => v.setInt16(44 + 2 * i, Math.round(s * 32767), true))
  return new Blob([data], { type: 'audio/wav' })
}
function neural(text: string, slow: boolean) {
  if (!engine) {
    const w = new Worker('/romanian/mihai.js', { type: 'module' })
    engine = w
    w.onerror = () => {
      if (engine === w) reset()
    }
    w.onmessage = ({ data: { id, audio } }) => {
      const task = jobs.get(id)
      jobs.delete(id)
      if (!task) return
      if (!audio) {
        task.reject()
        if (!loaded) reset()
        return
      }
      loaded = true
      task.resolve({ blob: wav(audio) })
    }
  }
  const id = ++count
  return new Promise<Clip>((resolve, reject) => {
    const timer = setTimeout(
      () => {
        if (jobs.has(id)) reset()
      },
      loaded ? 30000 : 90000,
    )
    jobs.set(id, {
      resolve: (clip) => {
        clearTimeout(timer)
        resolve(clip)
      },
      reject: () => {
        clearTimeout(timer)
        reject(Error('Voice unavailable'))
      },
    })
    engine!.postMessage({ id, text, slow })
  })
}
function remember(key: string, clip: Clip) {
  if (history.size >= 40) history.delete(history.keys().next().value!)
  history.set(key, clip)
  return clip
}
async function recording(text: string, signal: AbortSignal) {
  if (text.length > 90) return
  const key = 'clip:' + text
  if (history.has(key)) return history.get(key)
  try {
    index ??= fetch('/romanian/recordings.json', {
      cache: 'force-cache',
      signal: AbortSignal.timeout(6000),
    })
      .then((r) => r.json() as Promise<Index>)
      .catch((e) => {
        index = undefined
        throw e
      })
    const list = await index
    const term = Object.hasOwn(list, text) ? text : text.toLocaleLowerCase('ro')
    if (!Object.hasOwn(list, term) || signal.aborted) return
    const [speaker, path] = list[term]
    const file = encodeURIComponent(
      ('LL-Q7913 (ron)-' + speaker + '-' + term + '.wav').replaceAll(' ', '_'),
    )
    const url = 'https://upload.wikimedia.org/wikipedia/commons/' + path[0] + '/' + path + '/' + file
    const response = await fetch(url, {
      signal:
        typeof AbortSignal.any === 'function'
          ? AbortSignal.any([signal, AbortSignal.timeout(4800)])
          : AbortSignal.timeout(4800),
      referrerPolicy: 'no-referrer',
      credentials: 'omit',
      cache: 'force-cache',
    })
    if (!response.ok) return
    const blob = await response.blob()
    if (blob.size < 100 || (await blob.slice(0, 4).text()) !== 'RIFF') return
    return remember(key, { speaker, url: 'https://commons.wikimedia.org/wiki/File:' + file, blob })
  } catch {
    return
  }
}
function speakable(text: string) {
  const parts: string[] = []
  for (let line of text.replace(/([.!?…])\s+/gu, '$1\n').split(/\n+/u)) {
    line = line.trim()
    while (line.length > 122) {
      const cut = Math.max(line.lastIndexOf(' ', 122), 0) || 122
      parts.push(line.slice(0, cut))
      line = line.slice(cut).trim()
    }
    if (line) parts.push(line)
  }
  return parts.filter((p) => /[\p{L}\p{N}]/u.test(p))
}
function sound(
  audio: HTMLAudioElement,
  clip: Clip,
  slow: boolean,
  signal: AbortSignal,
  onStart: () => void,
) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted()
    const src = URL.createObjectURL(clip.blob)
    const finish = (failed = false) => {
      audio.onended = audio.onerror = audio.onplaying = null
      signal.removeEventListener('abort', cancel)
      URL.revokeObjectURL(src)
      if (failed) reject(Error('Playback failed'))
      else resolve()
    }
    const cancel = () => {
      audio.pause()
      finish()
    }
    signal.addEventListener('abort', cancel, { once: true })
    audio.onended = () => finish()
    audio.onerror = () => finish(true)
    audio.onplaying = onStart
    audio.src = src
    audio.preservesPitch = true
    audio.playbackRate = clip.speaker && slow ? 0.74 : 1
    audio.play().catch(() => {
      if (!signal.aborted && audio.src === src && audio.onended) finish(true)
    })
  })
}
function native(text: string, slow: boolean, signal: AbortSignal, report: Report) {
  return new Promise<void>((resolve, reject) => {
    const synth = window.speechSynthesis
    const voice = synth?.getVoices().find((v) => /^ro(-|_|$)/i.test(v.lang))
    if (!voice) return reject()
    const u = new SpeechSynthesisUtterance(text)
    u.voice = voice
    u.lang = 'ro-RO'
    u.rate = slow ? 0.68 : 0.92
    u.onstart = () => {
      if (!signal.aborted) report({ phase: 'playing', label: 'Romanian · Device voice' })
    }
    u.onend = () => resolve()
    u.onerror = () => reject()
    signal.addEventListener('abort', () => synth.cancel(), { once: true })
    synth.speak(u)
  })
}
export function stopAudio() {
  current?.abort()
  current = undefined
}
export function pronounce(input: string, slow: boolean, page: boolean, report: Report) {
  stopAudio()
  const task = (current = new AbortController())
  const signal = task.signal
  const text = input
    .trim()
    .normalize('NFC')
    .replace(/[şţŞŢ]/g, (c) => ({ ş: 'ș', ţ: 'ț', Ş: 'Ș', Ţ: 'Ț' })[c]!)
  const audio = (player ??= new Audio())
  // Prime this same media element within the tap, before any asynchronous work on iOS.
  const silent = URL.createObjectURL(wav(new Float32Array(400)))
  audio.src = silent
  void audio
    .play()
    .catch(() => {})
    .finally(() => URL.revokeObjectURL(silent))
  signal.addEventListener(
    'abort',
    () => {
      audio.pause()
      report(null)
    },
    { once: true },
  )
  const parts = speakable(text)
  let at = 0
  let info: Pick<SoundState, 'label' | 'url'> = { label: 'Mihai · Romanian' }
  const playing = () => {
    if (!signal.aborted) report({ phase: 'playing', ...info })
  }
  const prepare = async (i: number) => {
    signal.throwIfAborted()
    const key = (slow ? 'slow:' : 'voice:') + parts[i]
    return history.get(key) ?? remember(key, await neural(parts[i], slow))
  }
  async function run() {
    if (!parts.length) throw Error()
    report({ phase: 'loading', label: 'Preparing audio…' })
    const human = page ? undefined : await recording(text, signal)
    signal.throwIfAborted()
    if (human) {
      info = { label: 'Recording · ' + human.speaker, url: human.url }
      try {
        await sound(audio, human, slow, signal, playing)
        return
      } catch {
        signal.throwIfAborted()
      }
    }
    info = { label: 'Mihai · Romanian' }
    report({
      phase: 'loading',
      label: loaded ? 'Preparing audio…' : 'Loading Mihai · 45 MB on first use…',
    })
    let next = prepare(0)
    for (; at < parts.length; at++) {
      const clip = await next
      signal.throwIfAborted()
      // Only prefetch one sentence so changing cards or stopping is responsive.
      if (at + 1 < parts.length) {
        next = prepare(at + 1)
        void next.catch(() => {})
      }
      await sound(audio, clip, slow, signal, playing)
      signal.throwIfAborted()
    }
  }
  void run()
    .catch(async () => {
      if (signal.aborted) return
      info = { label: 'Romanian · Device voice' }
      await native(parts.slice(at).join(' ') || text, slow, signal, report)
    })
    .then(
      () => {
        if (!signal.aborted) report({ phase: 'done', ...info })
      },
      () => {
        if (!signal.aborted)
          report({
            phase: 'error',
            label: 'Couldn’t play Romanian audio. Check your connection and try again.',
          })
      },
    )
  return () => task.abort()
}

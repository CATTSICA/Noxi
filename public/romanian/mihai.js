// Run one sentence at a time in a dedicated module worker. The text never leaves this worker.
import * as ort from './ort.wasm.min.mjs'
import make from './phonemes.mjs'
ort.env.wasm.numThreads = 1
if (import.meta.url.startsWith('http')) ort.env.wasm.wasmPaths = new URL('./', import.meta.url).href
ort.env.logLevel = 'error'

async function bytes(name) {
  const response = await fetch(new URL(name, import.meta.url), { cache: 'force-cache' })
  if (!response.ok) throw Error('Voice file unavailable')
  return new Uint8Array(await response.arrayBuffer())
}
let sounds
async function init() {
  const [a, b, config, phonetics] = await Promise.all([
    bytes('mihai-f16-00.bin'),
    bytes('mihai-f16-01.bin'),
    bytes('mihai.json').then((data) => JSON.parse(new TextDecoder().decode(data))),
    make({
      locateFile: (n) => n,
      print: (line) => {
        sounds.push(...JSON.parse(line).phonemes)
      },
      printErr: () => {},
    }),
  ])
  const model = new Uint8Array(a.length + b.length)
  model.set(a)
  model.set(b, a.length)
  const session = await ort.InferenceSession.create(model, {
    executionProviders: ['wasm'],
    enableCpuMemArena: false,
  })
  return { session, phonetics, config }
}

async function render({ session, phonetics, config }, text, slow) {
  sounds = []
  phonetics.callMain([
    '-l',
    'ro',
    '--input',
    JSON.stringify([{ text }]),
    '--espeak_data',
    '/espeak-ng-data',
    '--allow_missing_phonemes',
  ])
  // Mihai uses the Piper 1.5 vowel clusters, not the legacy one-character IDs.
  const table = config.phoneme_id_map
  const ids = [1, 0]
  for (let i = 0; i < sounds.length; i++) {
    const pair = sounds[i] + sounds[i + 1]
    const key = table[pair] ? (i++, pair) : sounds[i]
    if (table[key]) ids.push(...table[key], 0)
  }
  if (ids.length <= 2) throw Error('Empty phonemes')
  ids.push(2)
  const { noise_scale, noise_w } = config.inference
  const result = await session.run({
    input: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
    input_lengths: new ort.Tensor('int64', BigInt64Array.of(BigInt(ids.length)), [1]),
    scales: new ort.Tensor('float32', Float32Array.of(noise_scale, slow ? 1.37 : 1.04, noise_w), [3]),
  })
  const pcm = result[session.outputNames[0]].data
  let peak = 0
  for (const sample of pcm) peak = Math.max(peak, Math.abs(sample))
  if (!(peak > 0.001)) throw Error('Silent audio')
  const audio = new Float32Array(pcm.length)
  for (let i = 0; i < audio.length; i++) audio[i] = (pcm[i] * 0.94) / peak
  return audio
}
let ready
let queue = Promise.resolve()
self.onmessage = ({ data: { id, text, slow } }) => {
  queue = queue.then(async () => {
    try {
      const voice = await (ready ??= init())
      const audio = await render(voice, text, slow)
      self.postMessage({ id, audio }, [audio.buffer])
    } catch (error) {
      self.postMessage({ id, error: String(error) })
    }
  })
}

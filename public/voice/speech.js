// Standalone Romanian WAV generator, GPL v3 or later. See COPYING.txt.
// Unmodified meSpeak 2.0.2 sources by Norbert Landsteiner et al. are in this directory.
// https://github.com/mikolalysenko/mespeak — based on https://github.com/kripken/speak.js
var module = { exports: {} }
importScripts('./ESpeak.js')
const engine = module.exports
function require(id) {
  if (id === './ESpeak.js') return engine
  throw Error('Unsupported module')
}
module = { exports: {} }
importScripts('./index.js')
const voice = module.exports
const load = (name) => fetch('./' + name + '.json').then((r) => r.json())
let ready
onmessage = async ({ data }) => {
  try {
    ready ??= Promise.all([load('mespeak_config'), load('en'), load('ro')]).then(([config, en, ro]) => {
      voice.loadConfig(config)
      voice.loadVoice(en)
      voice.loadVoice(ro)
    })
    await ready
    const wav = voice.speak(data.text, { voice: 'ro', speed: data.slow ? 104 : 145, rawdata: true })
    if (!wav || wav.byteLength < 45) throw Error('No speech')
    postMessage(wav, [wav])
  } catch {
    postMessage(null)
  }
}

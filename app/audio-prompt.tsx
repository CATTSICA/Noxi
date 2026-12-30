'use client'
import { useEffect, useRef, useState } from 'react'
import { Turtle, Volume2 } from 'lucide-react'

// Keep the Romanian fallback off the main thread. The engine is loaded only on demand.
export function AudioPrompt({ text }: { text: string }) {
  const [status, set] = useState('')
  const [playing, play] = useState(false)
  const [error, fail] = useState(false)
  const context = useRef<AudioContext | null>(null)
  const worker = useRef<Worker | null>(null)
  const source = useRef<AudioBufferSourceNode | null>(null)
  const run = useRef(0)
  function stop() {
    run.current++
    window.speechSynthesis?.cancel()
    source.current?.stop()
    source.current = null
    worker.current?.terminate()
    worker.current = null
  }
  useEffect(
    () => () => {
      stop()
      context.current?.close()
      context.current = null
    },
    [],
  )
  function listen(slow = false) {
    stop()
    const id = run.current
    const active = () => id === run.current
    const speech = window.speechSynthesis
    const native = speech?.getVoices().find((v) => v.lang.toLowerCase().startsWith('ro'))
    const message = (msg: string) => {
      if (active()) {
        set(msg)
        play(false)
      }
    }
    fail(false)
    play(true)
    set('Preparing audio…')
    let audio: AudioContext | null = null
    try {
      audio = context.current ??= new AudioContext()
      void audio.resume().catch(() => {})
    } catch {}
    function failed() {
      if (!active()) return
      fail(true)
      message('Couldn’t play audio. Check your sound settings and try again.')
      worker.current?.terminate()
      worker.current = null
    }
    function fallback() {
      if (!active()) return
      if (!audio) return failed()
      const ctx = audio
      try {
        const synth = (worker.current = new Worker('/voice/speech.js'))
        synth.onerror = failed
        synth.onmessage = async ({ data }) => {
          if (!active()) return
          synth.terminate()
          worker.current = null
          try {
            if (!data) throw Error()
            const buffer = await ctx.decodeAudioData(data)
            if (!active()) return
            const node = (source.current = ctx.createBufferSource())
            node.buffer = buffer
            node.connect(ctx.destination)
            node.onended = () => message('Played with the built-in Romanian voice')
            node.start()
            set('Playing with the built-in Romanian voice…')
          } catch {
            failed()
          }
        }
        synth.postMessage({ text, slow })
      } catch {
        failed()
      }
    }
    if (!native || !window.SpeechSynthesisUtterance) return fallback()
    try {
      const utterance = new SpeechSynthesisUtterance(text)
      utterance.lang = 'ro-RO'
      utterance.voice = native
      utterance.rate = slow ? 0.65 : 0.9
      utterance.onstart = () => {
        if (active()) set('Playing…')
      }
      utterance.onend = () => message('')
      utterance.onerror = () => fallback()
      speech.speak(utterance)
    } catch {
      fallback()
    }
  }
  return (
    <>
      <div className="listenRow">
        <button className="primary" onClick={() => listen()}>
          <Volume2 />
          {playing ? 'Play again' : 'Play audio'}
        </button>
        <button className="outline" onClick={() => listen(true)}>
          <Turtle />
          Slower
        </button>
      </div>
      {status && (
        <small role="status" className={error ? 'error' : ''}>
          {status}
        </small>
      )}
    </>
  )
}

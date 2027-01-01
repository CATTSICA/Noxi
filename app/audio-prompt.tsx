'use client'
import { BusyMark } from './motion'
import { useEffect, useRef, useState } from 'react'
import { Play, Square, Turtle, Volume2 } from 'lucide-react'
import { pronounce, type SoundState } from './pronunciation'
type Style = 'prompt' | 'page' | 'selection' | 'word' | 'card'
export function AudioPrompt({
  text,
  variant = 'prompt',
  hideSource = false,
}: {
  text: string
  variant?: Style
  hideSource?: boolean
}) {
  const [status, set] = useState<SoundState | null>(null)
  const cancel = useRef<(() => void) | null>(null)
  useEffect(() => {
    set(null)
    return () => {
      cancel.current?.()
      cancel.current = null
    }
  }, [text])
  const busy = status?.phase === 'playing' || status?.phase === 'loading'
  const page = variant === 'page'
  const prompt = variant === 'prompt'
  const label = page
    ? 'Listen to page'
    : variant === 'selection'
      ? 'Listen to selection'
      : variant === 'word'
        ? 'Listen'
        : 'Listen in Romanian'
  const start = (slow: boolean) => {
    cancel.current = pronounce(text, slow, page, set)
  }
  const icon =
    status?.phase === 'loading' ? (
      <BusyMark />
    ) : busy ? (
      <Square fill="currentColor" />
    ) : page ? (
      <Play fill="currentColor" />
    ) : (
      <Volume2 />
    )
  return (
    <div className={'voiceBox voice-' + variant}>
      <div className={prompt ? 'listenRow' : 'voiceButtons'}>
        <button
          type="button"
          className={
            prompt
              ? 'primary'
              : page
                ? 'listen ' + (busy ? 'picked' : '')
                : variant === 'selection'
                  ? 'speaker'
                  : 'icon'
          }
          aria-label={busy ? (page ? 'Stop reading' : 'Stop audio') : prompt ? 'Play audio' : label}
          title={busy ? 'Stop audio' : label}
          onClick={() => (busy ? cancel.current?.() : start(false))}
        >
          {icon}
          {page ? (
            <span>{busy ? 'Stop' : 'Listen'}</span>
          ) : prompt ? (
            busy ? (
              'Stop audio'
            ) : (
              'Play audio'
            )
          ) : null}
        </button>
        {!page && (
          <button
            type="button"
            className={prompt ? 'outline' : 'icon slowVoice'}
            title="Play more slowly"
            aria-label="Slower"
            onClick={() => start(true)}
          >
            <Turtle />
            {prompt && 'Slower'}
          </button>
        )}
      </div>
      {status && (
        <small role="status" className={'voiceSource ' + (status.phase === 'error' ? 'error' : '')}>
          {status.url ? (
            hideSource ? (
              'Romanian recording'
            ) : (
              <>
                <a href={status.url} target="_blank" rel="noreferrer">
                  {status.label}
                </a>{' '}
                ·{' '}
                <a
                  href="https://creativecommons.org/licenses/by-sa/4.0/"
                  target="_blank"
                  rel="noreferrer"
                >
                  CC BY-SA
                </a>
              </>
            )
          ) : (
            status.label
          )}
        </small>
      )}
    </div>
  )
}

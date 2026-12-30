'use client'
import { useMemo, useState, type ReactNode } from 'react'
import {
  Languages,
  TextCursorInput,
  ListChecks,
  Headphones,
  Volume2,
  Check,
  X,
  LoaderCircle,
} from 'lucide-react'
import { normalize } from './story'
import { cached, translate, regex, speak, type Vocab } from './model'
import { AudioPrompt } from './audio-prompt'
import { Flag } from './lumi'

const modes = [
  ['Translation', Languages, 'Read the Romanian and recall the English meaning.'],
  ['Fill the gap', TextCursorInput, 'Type the missing Romanian from your saved sentence.'],
  ['Multiple choice', ListChecks, 'Choose the matching English meaning.'],
  ['Listening', Headphones, 'Listen and type what you hear in Romanian.'],
] as const
export type Mode = (typeof modes)[number][0]
export function ModePicker({
  mode,
  change,
  home,
}: {
  mode: Mode
  change: (m: Mode) => void
  home: boolean
}) {
  return (
    <div className="practiceModes">
      {home && <h3>Practice mode</h3>}
      <div className="modeList" role="group" aria-label="Practice mode">
        {modes.map(([label, Icon]) => (
          <button
            className="modeButton"
            aria-pressed={mode === label}
            key={label}
            onClick={() => change(label)}
          >
            <Icon />
            {label}
          </button>
        ))}
      </div>
      {home && <p>{modes.find(([m]) => m === mode)?.[2]}</p>}
    </div>
  )
}

// Use whole tokens so a one-letter word never blanks letters inside other words.
export function gapSentence(context: string, target: string) {
  const tokens = [...context.matchAll(regex)],
    answer = [...target.matchAll(regex)].map((m) => normalize(m[0]))
  if (!answer.length || tokens.length <= answer.length) return ''
  let result = '',
    last = 0
  for (let i = 0; i <= tokens.length - answer.length; i++) {
    if (!answer.every((w, j) => normalize(tokens[i + j][0]) === w)) continue
    const end = tokens[i + answer.length - 1]
    result += context.slice(last, tokens[i].index) + '____'
    last = end.index + end[0].length
    i += answer.length - 1
  }
  return last ? result + context.slice(last) : ''
}
function shuffle<T>(arr: T[]) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}
function choices(meaning: string, pool: string[]) {
  if (!meaning) return []
  const used = new Set<string>()
  const list: string[] = []
  for (const item of [
    meaning,
    ...shuffle([...pool]),
    ...shuffle([
      'the train station',
      'a quiet street',
      'tomorrow',
      'to write',
      'window',
      'thank you',
      'winter',
      'on the left',
      'to read',
    ]),
  ]) {
    const parts = item
      .split(/[,;/]/)
      .map((s) => normalize(s))
      .filter(Boolean)
    if (!parts.length || parts.some((s) => used.has(s))) continue
    parts.forEach((k) => used.add(k))
    list.push(item)
    if (list.length === 4) break
  }
  return shuffle(list)
}
function ContextHint({ context }: { context: string }) {
  const [hint, set] = useState(cached(context))
  const [busy, wait] = useState(false)
  const [error, fail] = useState(false)
  if (hint) return <p lang="en">{hint}</p>
  return (
    <button
      className="link"
      disabled={busy}
      onClick={async () => {
        wait(true)
        try {
          set(await translate(context))
        } catch {
          fail(true)
        } finally {
          wait(false)
        }
      }}
    >
      {busy ? 'Translating…' : error ? 'Retry English hint' : 'Show English hint'}
    </button>
  )
}
export function PracticeCard({
  mode,
  card,
  pool,
  meaning,
  busy,
  reveal,
  show,
  children,
}: {
  mode: Mode
  card: Vocab
  pool: string[]
  meaning: string
  busy: boolean
  reveal: boolean
  show: () => void
  children: ReactNode
}) {
  const [typed, type] = useState('')
  const [selected, select] = useState('')
  const gap = mode === 'Fill the gap' ? gapSentence(card.context, card.text) : ''
  const listening = mode === 'Listening',
    filling = mode === 'Fill the gap',
    multiple = mode === 'Multiple choice'
  const options = useMemo(() => (multiple ? choices(meaning, pool) : []), [multiple, meaning, pool])
  const submitted = typed.trim()
  const exact = normalize(submitted) === normalize(card.text)
  const plain = (s: string) => normalize(s).normalize('NFD').replace(/\p{M}/gu, '')
  const close = !exact && plain(submitted) === plain(card.text)
  const canType = listening || filling
  return (
    <div className="panel deck practiceCard">
      {!canType && (
        <>
          <Flag />
          <h2 lang="ro">{card.text}</h2>
          <button className="icon" aria-label="Listen in Romanian" onClick={() => speak(card.text)}>
            <Volume2 />
          </button>
          {card.context !== card.text && <p lang="ro">{card.context}</p>}
        </>
      )}
      {multiple && (
        <>
          <p>Choose the English meaning</p>
          {busy && !meaning && (
            <small className="row">
              <LoaderCircle className="spin" />
              Finding the meaning…
            </small>
          )}
          {!busy && !meaning && !reveal && (
            <small>No English meaning yet. Reveal the card to add one.</small>
          )}
          {!!options.length && (
            <div className="choiceGrid">
              {options.map((opt, i) => (
                <button
                  key={opt}
                  disabled={reveal}
                  className={
                    'choice' +
                    (reveal && opt === meaning
                      ? ' correct'
                      : reveal && opt === selected
                        ? ' incorrect'
                        : '')
                  }
                  onClick={() => {
                    select(opt)
                    show()
                  }}
                >
                  <b>{'ABCD'[i]}</b>
                  <span>{opt}</span>
                  {reveal && (opt === meaning ? <Check /> : opt === selected ? <X /> : null)}
                </button>
              ))}
            </div>
          )}
          {reveal && selected && (
            <strong role="status" className={selected === meaning ? 'saved' : 'error'}>
              {selected === meaning ? 'Correct!' : 'You chose “' + selected + '”.'}
            </strong>
          )}
        </>
      )}
      {canType && (
        <>
          <p>
            {listening
              ? 'Type what you hear'
              : gap
                ? 'Complete the sentence'
                : 'Write the Romanian translation'}
          </p>
          {listening ? (
            <AudioPrompt text={card.text} />
          ) : gap ? (
            <>
              <h2 lang="ro" className="gapPrompt">
                {gap}
              </h2>
              <ContextHint context={card.context} />
            </>
          ) : (
            <h3>
              {meaning ||
                (busy ? 'Finding the meaning…' : 'No sentence or meaning saved. Reveal to add one.')}
            </h3>
          )}
          {!reveal ? (
            <form
              className="field answerForm"
              onSubmit={(e) => {
                e.preventDefault()
                show()
              }}
            >
              <input
                lang="ro"
                aria-label="Romanian answer"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={typed}
                placeholder={gap ? 'Missing Romanian word or phrase' : 'Type in Romanian'}
                onChange={(e) => type(e.target.value)}
              />
              <button className="primary" type="submit">
                {submitted ? 'Check answer' : 'Reveal answer'}
              </button>
            </form>
          ) : (
            <>
              {submitted && (
                <div role="status" className="answerResult">
                  <strong className={exact ? 'saved' : close ? '' : 'error'}>
                    {exact
                      ? 'Correct!'
                      : close
                        ? 'Almost! Check the Romanian accents.'
                        : 'Compare your answer'}
                  </strong>
                  {!exact && <p>Your answer · {submitted}</p>}
                </div>
              )}
              <h2 lang="ro">{card.text}</h2>
              {!listening && (
                <button
                  className="icon"
                  aria-label="Listen in Romanian"
                  onClick={() => speak(card.text)}
                >
                  <Volume2 />
                </button>
              )}
              {card.context !== card.text && <p lang="ro">{card.context}</p>}
            </>
          )}
        </>
      )}
      {!reveal && !canType && (
        <button className={multiple ? 'link' : 'primary'} onClick={show}>
          {multiple ? 'Reveal answer' : 'Show answer'}
        </button>
      )}
      {reveal && children}
    </div>
  )
}

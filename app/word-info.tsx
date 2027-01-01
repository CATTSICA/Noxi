import { useEffect, useMemo, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { explain } from './explain'
import { parsePage } from './model'
import { normalize } from './story'
import { dictionary, conjugations, kinds, matches, persons, selectedTense, type Entry } from './grammar'

function Credits() {
  return (
    <a href="/forms/credits.txt" target="_blank" rel="noreferrer">
      Wiktionary via Kaikki · CC BY-SA
    </a>
  )
}

function FormList({ labels, values, word }: { labels: string[]; values: string[]; word: string }) {
  const last = word.split(' ').at(-1)
  return (
    <dl>
      {labels.map((label, i) => {
        const value = values[i]
        if (!value) return null
        const highlight = value === word || (!word.includes(' ') && value.endsWith(' ' + last))
        return (
          <div key={label}>
            <dt lang={labels === persons ? 'ro' : 'en'}>{label}</dt>
            <dd lang="ro" className={highlight ? 'originalForm' : ''}>
              {value}
            </dd>
          </div>
        )
      })}
    </dl>
  )
}

function Paradigm({ entry, word, context }: { entry: Entry; word: string; context: string }) {
  const tenses = conjugations(entry)
  const [tense, setTense] = useState(() => selectedTense(entry, word, context))
  const active = tenses[tense] || tenses[0]
  return (
    <>
      <label className="grammarSelect">
        <select aria-label="Verb tense" value={tense} onChange={(e) => setTense(+e.target.value)}>
          {tenses.map((t, i) => (
            <option key={t.name} value={i}>
              {t.name}
            </option>
          ))}
        </select>
        <ChevronDown size={16} />
      </label>
      <div aria-live="polite">
        <div className="tenseName" lang="ro">
          {active.ro}
        </div>
        <FormList labels={persons} values={active.values} word={word} />
      </div>
    </>
  )
}

function VerbExplorer({ verbs, word, context }: { verbs: Entry[]; word: string; context: string }) {
  const [index, select] = useState(0)
  const verb = verbs[index] || verbs[0]
  return (
    <details className="forms verbExplorer">
      <summary>
        Verb conjugations <ChevronDown size={16} />
      </summary>
      <div>
        <div className="infinitive">
          Infinitive
          {verbs.length === 1 ? (
            <strong lang="ro">a {verb.forms[0]}</strong>
          ) : (
            <label className="grammarSelect">
              <select
                aria-label="Choose infinitive"
                value={index}
                onChange={(e) => select(+e.target.value)}
              >
                {verbs.map((entry, i) => (
                  <option key={i} value={i}>
                    a {entry.forms[0]}
                    {entry.hint ? ' · ' + entry.hint : ''}
                  </option>
                ))}
              </select>
              <ChevronDown size={16} />
            </label>
          )}
        </div>
        <Paradigm key={verb.forms.join('|')} entry={verb} word={word} context={context} />
        <Credits />
      </div>
    </details>
  )
}

type WhyProps = { word: string; context: string; contextAt?: number; entries?: Entry[] }

export function Why({ word, context, contextAt, entries }: WhyProps) {
  const [open, toggle] = useState(false)
  const [index, select] = useState(-1)
  const tokens = useMemo(() => (open ? parsePage(word).words : []), [word, open])
  const part = tokens[index]
  const [info, setInfo] = useState<Entry[] | null>(null)
  const lookup = part?.key || (!entries && tokens.length === 1 ? tokens[0].key : '')
  useEffect(() => {
    if (!lookup || !open) return
    let current = true
    dictionary(lookup.charCodeAt(0))
      .then((rows) => {
        if (current) setInfo(matches(rows, lookup, context || word))
      })
      .catch(() => {
        if (current) setInfo([])
      })
    return () => {
      current = false
    }
  }, [lookup, context, word, open])
  const sentence = context || word
  const at = contextAt ?? sentence.toLocaleLowerCase('ro').indexOf(word)
  const selected = part?.key || word
  const offset = at < 0 ? -1 : at + (part?.start || 0)
  const points = open ? explain(selected, sentence, offset, lookup ? info || [] : entries || []) : []
  return (
    <details className="forms why" onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>
        Why is this written this way? <ChevronDown size={16} />
      </summary>
      {open && (
        <div>
          {context && (
            <p lang="ro">
              {offset < 0 ? (
                context
              ) : (
                <>
                  {context.slice(0, offset)}
                  <mark>{context.slice(offset, offset + selected.length)}</mark>
                  {context.slice(offset + selected.length)}
                </>
              )}
            </p>
          )}
          {tokens.length > 1 && (
            <div className="whyParts">
              <button
                aria-pressed={!part}
                onClick={() => {
                  setInfo(null)
                  select(-1)
                }}
              >
                Whole selection
              </button>
              {tokens.map((t, i) => (
                <button
                  key={i}
                  lang="ro"
                  aria-pressed={i === index}
                  onClick={() => {
                    if (index !== i) {
                      setInfo(null)
                      select(i)
                    }
                  }}
                >
                  {t.raw}
                </button>
              ))}
            </div>
          )}
          {points.map((point) => (
            <p key={point.form + point.why}>
              <strong lang="ro">{point.form}</strong> · {point.why}
            </p>
          ))}
          {!points.length && (
            <p>
              {lookup && !info
                ? 'Checking this form…'
                : 'No clear grammar match for this selection. Try another word or include the words around it.'}
            </p>
          )}
          {!!points.length && (
            <small>Based on Romanian grammar patterns. Context can change the reading.</small>
          )}
        </div>
      )}
    </details>
  )
}

function Grammar({ word, context, contextAt, english }: WhyProps & { english: string }) {
  const [rows, setRows] = useState<Entry[]>([])
  const [failed, fail] = useState(false)
  const [attempt, retry] = useState(0)
  const code = word.split(' ').at(-1)!.charCodeAt(0)
  useEffect(() => {
    let current = true
    dictionary(code)
      .then((result) => {
        if (current) setRows(result)
      })
      .catch(() => {
        if (current) fail(true)
      })
    return () => {
      current = false
    }
  }, [code, attempt])
  const entries = useMemo(() => matches(rows, word, context, english), [rows, word, context, english])
  if (failed)
    return (
      <button
        className="link"
        onClick={() => {
          fail(false)
          retry(attempt + 1)
        }}
      >
        Retry grammar lookup
      </button>
    )
  const verbs = entries.filter((entry) => entry.verb)
  const others = entries.filter((entry) => !entry.verb)
  const genders = [
    ...new Set(others.filter((r) => ['m', 'n', 'f'].includes(r.kind)).map((r) => kinds[r.kind])),
  ]
  return (
    <>
      {!!genders.length && (
        <div className="nounGender" aria-live="polite">
          {genders.map((label) => (
            <span key={label}>{label}</span>
          ))}
        </div>
      )}
      {!!others.length && (
        <details className="forms">
          <summary>
            Word forms <ChevronDown size={16} />
          </summary>
          <div>
            {others.map((entry, i) => {
              const labels =
                entry.kind === 'adj' || entry.kind === 'det'
                  ? ['Masculine singular', 'Feminine singular', 'Masculine plural', 'Feminine plural']
                  : ['Singular', 'Plural']
              return (
                <div key={i}>
                  <strong>
                    {kinds[entry.kind]}
                    {others.length > 1 && entry.hint ? ' · ' + entry.hint : ''}
                  </strong>
                  <FormList labels={labels} values={entry.forms} word={word} />
                </div>
              )
            })}
            <Credits />
          </div>
        </details>
      )}
      {!!verbs.length && <VerbExplorer verbs={verbs} word={word} context={context} />}
      <Why {...{ word, context, contextAt, entries }} />
    </>
  )
}

export function WordInfo({
  text,
  counts,
  compact = false,
  context = '',
  contextAt,
  english = '',
}: {
  text: string
  counts: Map<string, number>
  compact?: boolean
  context?: string
  contextAt?: number
  english?: string
}) {
  const word = normalize(text)
  const single = !word.includes(' ')
  const lookup =
    !compact &&
    /^(?:(?:a|am|ai|ați|au|voi|vei|va|vom|veți|vor|aș|ar|să) (?:fi )?)?[a-zăâîșț]+$/.test(word)
  if (!word || (!single && compact)) return null
  const n = counts.get(word) || 0
  return (
    <div className="wordInfo">
      {single && (
        <span title="Counts each visible occurrence once per page visit, across books.">
          Seen {n.toLocaleString('en-GB')} {n === 1 ? 'time' : 'times'}
        </span>
      )}
      {!compact && !lookup && /\p{L}/u.test(word) && (
        <Why key={word + '|' + context + '|' + contextAt} {...{ word, context, contextAt }} />
      )}
      {lookup && (
        <Grammar
          key={word + '|' + context + '|' + contextAt}
          word={word}
          context={context}
          contextAt={contextAt}
          english={english}
        />
      )}
    </div>
  )
}

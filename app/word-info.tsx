import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { normalize } from './story'

const types: Record<string, string> = {
  adj: 'Adjective',
  det: 'Determiner',
  m: 'Masculine noun',
  f: 'Feminine noun',
  n: 'Neuter noun',
  noun: 'Noun',
  verb: 'Verb · present tense',
}
const tables = new Map<number, Promise<string[][]>>()
async function formsFor(word: string) {
  const code = word.charCodeAt(0)
  if (!tables.has(code)) {
    const table = fetch('/forms/' + code + '.json')
      .then((r) => {
        if (r.status === 404) return []
        if (!r.ok) throw Error()
        return r.json() as Promise<string[][]>
      })
      .catch((error) => {
        tables.delete(code)
        throw error
      })
    tables.set(code, table)
  }
  const rows = await tables.get(code)!
  return rows.filter((row) => row.includes(word, 1))
}

function Forms({ word }: { word: string }) {
  const [results, set] = useState<string[][] | null>(null)
  const [failed, fail] = useState(false)
  if (!/^[a-zăâîșț]+$/.test(word)) return null
  return (
    <details
      className="forms"
      onToggle={(e) => {
        if (e.currentTarget.open && !results) {
          fail(false)
          formsFor(word)
            .then(set)
            .catch(() => fail(true))
        }
      }}
    >
      <summary>
        Word forms <ChevronDown size={16} />
      </summary>
      <div aria-live="polite">
        {failed
          ? 'Couldn’t load forms. Reopen to retry.'
          : !results
            ? 'Loading…'
            : !results.length
              ? 'No forms listed for this word.'
              : results.map(([kind, ...forms], i) => {
                  const labels =
                    kind === 'adj' || kind === 'det'
                      ? [
                          'Masculine singular',
                          'Feminine singular',
                          'Masculine plural',
                          'Feminine plural',
                        ]
                      : kind === 'verb'
                        ? ['Infinitive', 'Eu', 'Tu', 'El / Ea', 'Noi', 'Voi', 'Ei / Ele']
                        : ['Singular', 'Plural']
                  return (
                    <div key={i}>
                      <strong>{types[kind]}</strong>
                      <dl>
                        {labels.map((label, j) => (
                          <div key={label}>
                            <dt>{label}</dt>
                            <dd lang="ro" className={forms[j] === word ? 'originalForm' : ''}>
                              {kind === 'verb' && j === 0 && 'a '}
                              {forms[j]}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  )
                })}
        {!!results?.length && (
          <a href="/forms/credits.txt" target="_blank" rel="noreferrer">
            Wiktionary via Kaikki · CC BY-SA
          </a>
        )}
      </div>
    </details>
  )
}

export function WordInfo({
  text,
  counts,
  compact = false,
}: {
  text: string
  counts: Map<string, number>
  compact?: boolean
}) {
  const word = normalize(text)
  if (!word || word.includes(' ')) return null
  const n = counts.get(word) || 0
  return (
    <div className="wordInfo">
      <span title="Counts each visible occurrence once per page visit, across books.">
        Seen {n.toLocaleString('en-GB')} {n === 1 ? 'time' : 'times'}
      </span>
      {!compact && <Forms key={word} word={word} />}
    </div>
  )
}

import { normalize, story, sentences } from './story'

type Verb = {
  variant?: boolean
  imperfect: string[]
  simple: string[]
  pluperfect: string[]
  subjunctive: string[]
  participle: string
  imperative: string[]
}
export type Entry = {
  kind: 'm' | 'f' | 'n' | 'noun' | 'adj' | 'det' | 'verb'
  forms: string[]
  aliases: string[]
  hint?: string
  verb?: Verb
}
const tables = new Map<number, Promise<Entry[]>>()
export function dictionary(code: number) {
  if (!tables.has(code)) {
    const table = fetch('/forms/' + code + '.json?v=2')
      .then((r) => {
        if (r.status === 404) return []
        if (!r.ok) throw Error()
        return r.json() as Promise<Entry[]>
      })
      .catch((error) => {
        tables.delete(code)
        throw error
      })
    tables.set(code, table)
  }
  return tables.get(code)!
}

export const kinds = {
  adj: 'Adjective',
  det: 'Determiner',
  m: 'Masculine noun',
  f: 'Feminine noun',
  n: 'Neuter noun',
  noun: 'Noun',
  verb: 'Verb',
}

export const persons = ['Eu', 'Tu', 'El / Ea', 'Noi', 'Voi', 'Ei / Ele']
const past = ['am', 'ai', 'a', 'am', 'ați', 'au']
const future = ['voi', 'vei', 'va', 'vom', 'veți', 'vor']
const conditional = ['aș', 'ai', 'ar', 'am', 'ați', 'ar']

export function conjugations(entry: Entry) {
  const {
    verb,
    forms: [infinitive, ...present],
  } = entry
  if (!verb) return []
  // Respect incomplete paradigms (e.g. plouă only has third person singular).
  const combine = (auxiliary: string[], base: string) =>
    present.map((form, i) => (form && base ? auxiliary[i] + ' ' + base : ''))
  const perfect = verb.participle && 'fi ' + verb.participle
  const imperative = ['', verb.imperative[0], '', '', verb.imperative[1], '']
  return [
    { name: 'Present', ro: 'Prezent', values: present },
    { name: 'Compound past', ro: 'Perfect compus', values: combine(past, verb.participle) },
    { name: 'Imperfect', ro: 'Imperfect', values: verb.imperfect },
    { name: 'Simple past', ro: 'Perfect simplu', values: verb.simple },
    { name: 'Pluperfect', ro: 'Mai-mult-ca-perfect', values: verb.pluperfect },
    { name: 'Future', ro: 'Viitor', values: combine(future, infinitive) },
    { name: 'Future perfect', ro: 'Viitor anterior', values: combine(future, perfect) },
    {
      name: 'Present subjunctive',
      ro: 'Conjunctiv prezent',
      values: verb.subjunctive.map((v) => v && 'să ' + v),
    },
    {
      name: 'Past subjunctive',
      ro: 'Conjunctiv perfect',
      values: combine(Array(6).fill('să'), perfect),
    },
    {
      name: 'Present conditional',
      ro: 'Condițional prezent',
      values: combine(conditional, infinitive),
    },
    { name: 'Past conditional', ro: 'Condițional perfect', values: combine(conditional, perfect) },
    { name: 'Imperative', ro: 'Imperativ', values: imperative },
  ].filter((t) => t.values.some(Boolean))
}

// The starter story has a known context. Don't label “vine” (comes) as
// the plural of “vână” (vein), or “sare” (jumps) as the noun for salt.
const starterReadings = new Map(
  Object.entries({
    la: '',
    verde: 'adj',
    soarele: 'soare',
    încet: 'adj',
    vine: 'veni',
    miros: 'miros',
    iau: 'lua',
    mică: 'adj',
    masă: 'table',
    spătarul: 'n',
    aurii: 'adj',
    tare: 'adj',
    locul: 'loc',
    matei: '',
    ochi: 'm',
    mine: '',
    fată: 'fată',
    da: '',
    pot: 'putea',
    dar: '',
    dacă: '',
    ai: 'avea',
    care: '',
    băiat: 'băiat',
    aleg: 'alege',
    flori: 'floare',
    sare: 'sări',
  }),
)

const starterSentences = new Set(sentences(story))
const auxiliary = new Map([
  ['are', 'avea'],
  ['ai', 'avea'],
  ['am', 'avea'],
  ['voi', 'vrea'],
])

// Sentence translations are inflected, while the form tables use lemmas.
const inflected: Record<string, string> = {
  jumps: 'jump', jumping: 'jump', wears: 'carry', wearing: 'carry', carries: 'carry',
  coming: 'come', "i'm coming": 'come', 'we come': 'come',
  lies: 'lie', 'ask for': 'request', children: 'child', copies: 'copy', laughed: 'laugh',
  meal: 'table', 'school desk': 'desk',
}

function meaning(s: string) {
  return normalize(s).replace(/^(?:of the|the|an?|i|they|you|to) /, '')
}

export function matches(rows: Entry[], word: string, context = '', english = '') {
  const key = word.split(' ').at(-1)!
  let hits = rows.filter((r) => r.forms.includes(key) || r.aliases.includes(key))
  const standard = hits.filter((r) => !r.verb?.variant)
  if (standard.length) hits = standard
  if (word !== key) {
    return hits.filter(
      (r) =>
        r.verb &&
        (word === 'a ' + r.forms[0] || conjugations(r).some((t) => t.values.includes(word))),
    )
  }
  if (
    (starterSentences.has(context) || (context.includes(' ') && story.includes(context))) &&
    starterReadings.has(word)
  ) {
    const reading = starterReadings.get(word)
    return hits.filter((r) => r.kind === reading || r.forms[0] === reading || r.hint === reading)
  }
  if (hits.length > 1 && context) {
    const compound = hits.filter(
      (r) => r.verb && compoundIndex(conjugations(r), word, context) >= 0,
    )
    if (compound.length) return compound
  }
  // Prefer an exact gloss over guessing by Romanian suffix. Preserve competing
  // genders when there isn't enough information to choose a noun sense.
  const meanings = english.split(/[,;]/).map(meaning).filter(Boolean)
  const lemma = inflected[normalize(english)]
  if (typeof lemma === 'string') meanings.push(lemma)
  if (meaning(english) === 'has' || meaning(english) === 'have') meanings.push('have')
  if (meaning(english) === 'is' || meaning(english) === 'are') meanings.push('be')
  if (word === 'mere' && meanings.includes('apples'))
    hits = hits.filter((r) => r.forms[0] === 'măr')
  const certain = hits.filter((r) => r.hint && meanings.includes(meaning(r.hint)))
  if (certain.length) {
    hits = certain
  }
  function rank(r: Entry) {
    if (auxiliary.get(word) === r.forms[0]) return -1
    if (r.forms[0] === word) return 0
    if (r.forms.includes(word)) return 1
    return 2
  }
  return hits.sort((a, b) => rank(a) - rank(b))
}

function compoundIndex(tenses: ReturnType<typeof conjugations>, word: string, context: string) {
  const phrase = normalize(context)
  const last = word.split(' ').at(-1)!
  // Prefer an explicit auxiliary in the passage over an ambiguous bare form.
  return tenses.findIndex((t) =>
    t.values.some(
      (v) =>
        v &&
        ((v === word && word.includes(' ')) ||
          (v.endsWith(' ' + last) && (' ' + phrase + ' ').includes(' ' + v + ' '))),
    ),
  )
}

export function selectedTense(entry: Entry, word: string, context: string) {
  const tenses = conjugations(entry)
  const exact = compoundIndex(tenses, word, context)
  const last = word.split(' ').at(-1)!
  if (exact >= 0) return exact
  if (entry.forms[0] === last) return 0
  return Math.max(
    0,
    tenses.findIndex((t) => t.values.some((v) => v === last || v.endsWith(' ' + last))),
  )
}

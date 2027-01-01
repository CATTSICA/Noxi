import { conjugations, kinds, persons, type Entry } from './grammar'
import { expressionGloss } from './expressions'
import { normalize } from './story'

type Point = { form: string; why: string }
const tenseGuide: Record<string, string> = {
  Present: 'The present can describe what happens now or regularly.',
  'Compound past':
    'A short form of a avea combines with a past participle to describe a completed action.',
  Imperfect: 'This past tense often describes background events or something that used to happen.',
  'Simple past': 'This form tells of a completed event, often in written stories.',
  Pluperfect: 'This action had already happened before another past event.',
  Future: 'A future auxiliary comes before the infinitive without a.',
  'Future perfect': 'The action will already be complete by a future point.',
  'Present subjunctive':
    'Să introduces a dependent verb, often after a wish, need or possibility. Unlike an English infinitive, this verb still agrees with its subject.',
  'Past subjunctive': 'Să fi plus a participle refers to a possible or imagined past action.',
  'Present conditional': 'The auxiliary gives the sense of “would” and the next verb gives the action.',
  'Past conditional': 'The auxiliary plus fi and a participle gives the sense of “would have”.',
  Imperative: 'This form gives an instruction or makes a request.',
}
const hints = new Map(
  Object.entries({
    un: 'Before a masculine or neuter singular noun, un usually means “a” or “one”. Compare o for a feminine noun.',
    o: 'Before a feminine singular noun, o can mean “a” or “one”. Next to a verb it can also stand for “her” or “it”.',
    niște: 'This introduces an unspecified number or amount, like “some”.',
    eu: 'Eu is the subject form “I”. Romanian often leaves this pronoun out because the verb ending can show who is acting.',
    el: 'El is a masculine singular pronoun. As a subject, it goes with a third-person singular verb.',
    ea: 'Ea is a feminine singular pronoun. As a subject, it goes with a third-person singular verb.',
    te: 'This is the short object or reflexive form of tu. It can mean “you” or “yourself” before a verb.',
    vă: 'This short pronoun can refer to several people or to someone addressed politely.',
    îi: 'This short pronoun can mean “to him” or “to her”, or stand for a masculine plural direct object.',
    mai: 'Before an adjective or adverb, mai can form a comparison. With verbs it can mean “still” or “again”.',
    foarte:
      'Before an adjective or adverb, foarte strengthens its meaning, like “very”. It keeps the same form.',
    și: 'Often joins words or clauses in the same role, like “and”. It can also mean “too”.',
    dar: 'As a conjunction, dar introduces a contrast with the previous idea.',
    iar: 'Between two clauses, iar often introduces a different subject or a contrast.',
    dacă: 'This introduces a condition (“if”) or an indirect question (“whether”).',
    că: 'This can introduce what someone says, thinks or knows. English often leaves out “that”.',
    care: 'In a relative clause, care links a noun to information about it. Pe care often marks the object.',
    când: 'This points to the time of an event or introduces a question about time.',
    nu: 'Romanian normally places nu before the verb group to make it negative.',
    să: 'Să marks the subjunctive. The verb that follows still changes with the person doing the action.',
    în: 'This preposition introduces a location, destination or time. Common places often appear without a definite article after în.',
    la: 'La can point to where something happens or where someone is going. The verb helps distinguish “at” from “to”.',
    din: 'Din combines de and în. It can express origin, material or membership in a group.',
    de: 'De often links a noun to its type, contents or purpose, as in ceașcă de cafea (“cup of coffee”).',
    pe: 'Pe can indicate a surface (“on”). Before a person or pronoun it can also mark the direct object.',
    spre: 'Spre expresses direction towards a place or goal.',
    pentru: 'Pentru can introduce the intended recipient or purpose of an action.',
    cu: 'Cu often introduces a companion, instrument or manner, as in cu voce tare (“out loud”).',
    fără: 'Fără introduces something absent or excluded, like “without”.',
    lângă: 'This preposition places something beside another person or object.',
    se: 'This short pronoun often belongs to a reflexive verb. It precedes the verb and can refer back to a third-person subject.',
    mă: 'This short form of “me” comes before the verb. With an eu subject it can refer back to the speaker.',
    îmi: 'This is the short dative form for “to me”. Before a verb it can also express whose object is involved.',
    îți: 'This is the short dative form for “to you” when speaking to one person informally.',
    lui: 'Before a masculine name, lui often expresses “to” or “of”. After a noun it can mean “his”.',
    este: 'This is the third-person singular present of a fi (“to be”). In conversation e is a shorter alternative.',
    e: 'E is a short form of este, the third-person singular present of a fi (“to be”).',
    sunt: 'This present form of a fi can go with eu (“I am”) or ei and ele (“they are”).',
    's-a':
      'The hyphen joins the shortened reflexive se to the past auxiliary a. Compare sa, the possessive meaning “his” or “her”.',
    'm-am':
      'The hyphen joins a shortened mă and the past auxiliary am. The following participle supplies the action.',
    'mi-a':
      'Mi is the short dative “to me”. The hyphen connects it to a, which can introduce a past participle.',
    'n-am': 'This joins nu and am. The missing vowel is marked with a hyphen.',
  }),
)

function morphology(entry: Entry, word: string, before: string, after: string): Point | undefined {
  const [base, plural] = entry.forms
  if (entry.verb) {
    // Match the exact neighbours of this occurrence, trying compound forms first.
    const options = conjugations(entry)
      .flatMap((t) =>
        t.values.flatMap((form, i) => {
          if (!form) return []
          const middle = (' ' + before + ' ' + word).trim()
          if (
            form === word ||
            ((' ' + middle).endsWith(' ' + form) && form.endsWith(' ' + word)) ||
            (form.startsWith(word + ' ') && (word + ' ' + after + ' ').startsWith(form + ' '))
          )
            return [{ form, tense: t.name, i }]
          return []
        }),
      )
      .sort((a, b) => b.form.length - a.form.length)
    const best = options[0]
    if (best) {
      const people = options
        .filter((o) => o.form === best.form && o.tense === best.tense)
        .map((o) => persons[o.i].toLowerCase())
      const who = people.length === 6 ? 'all persons' : people.join(' or ')
      return {
        form: best.form,
        why:
          'This matches the ' +
          best.tense.toLowerCase() +
          ' of a ' +
          base +
          ' for ' +
          who +
          '. ' +
          tenseGuide[best.tense],
      }
    }
    if (word === base || word === 'a ' + base)
      return {
        form: word,
        why: 'The infinitive is a ' + base + '. The initial a is often omitted after a putea (“can”).',
      }
    if (word === entry.verb.participle)
      return {
        form: word,
        why:
          'This is the participle of a ' + base + '. With a form of a avea it builds the compound past.',
      }
    return
  }
  if (entry.kind === 'adj' || entry.kind === 'det') {
    const labels = ['masculine singular', 'feminine singular', 'masculine plural', 'feminine plural']
    const forms = labels.filter((_, i) => entry.forms[i] === word)
    if (!forms.length) return
    const term = entry.kind === 'adj' ? 'adjective' : 'determiner'
    return {
      form: word,
      why:
        'The ' +
        term +
        ' ' +
        base +
        ' agrees with its noun in gender and number. ' +
        'This form fits ' +
        forms.join(' or ') +
        '.',
    }
  }
  const intro = base + ' is a ' + kinds[entry.kind].toLowerCase() + '. '
  let reason = ''
  if (word === plural && plural !== base) reason = 'This is its plural form.'
  else if (word === base)
    reason =
      'This is the dictionary form.' +
      (entry.kind === 'n'
        ? ' Neuter nouns behave like masculine nouns in the singular and feminine nouns in the plural.'
        : '')
  else if (word.endsWith('lor')) reason = 'The plural ending -lor can express “of the” or “to the”.'
  else if (word.endsWith('lui') || word.endsWith('ei') || (entry.kind === 'f' && word === plural + 'i'))
    reason = 'This can be a definite genitive or dative form, used for possession or a recipient.'
  else if (word === plural + 'le' || word === plural + 'i' || word.endsWith('ile'))
    reason = 'The definite article is attached to the plural noun, giving the sense of “the”.'
  else if (word.endsWith('ul') || word.endsWith('le') || word.endsWith('a') || word.endsWith('l'))
    reason =
      'Romanian attaches the definite article to the noun. Here ' +
      word +
      ' carries the sense of “the” with it.'
  else return
  return { form: word, why: intro[0].toLocaleUpperCase('ro') + intro.slice(1) + reason }
}

export function explain(text: string, context: string, at: number | undefined, entries: Entry[]) {
  const word = normalize(text)
  const sentence = context || text
  const start = at ?? sentence.toLocaleLowerCase('ro').indexOf(text.toLocaleLowerCase('ro'))
  const prev =
    start < 0
      ? ''
      : normalize(
          sentence
            .slice(0, start)
            .split(/[,;.!?]/)
            .at(-1) || '',
        )
  const next = start < 0 ? '' : normalize(sentence.slice(start + text.length).split(/[,;.!?]/)[0])
  const around = [prev, word, next].filter(Boolean).join(' ')
  const points: Point[] = []
  const like = /(?:^| )((?:îmi|îți|îi|ne|vă|le) (?:place|plac))(?= |$)/u.exec(around)?.[1]
  if (
    /^(am|ai|a|ați|au)$/.test(word) &&
    /^(?:[a-zăâîșț]+(?:at|it|ut|ât)|mers|fost|spus|scris|făcut|pus|luat)(?: |$)/u.test(next)
  ) {
    const form = word + ' ' + next.split(' ')[0]
    points.push({
      form,
      why:
        'Here ' +
        word +
        ' can act as a past auxiliary. Together with the participle it expresses a completed action. The auxiliary changes with the subject.',
    })
  }
  if (like) {
    const [pronoun, verb] = like.split(' ')
    const plural = verb === 'plac'
    points.push({
      form: like,
      why:
        'Romanian treats the thing liked as the subject. Think “' +
        (plural ? 'they are' : 'it is') +
        ' pleasing to someone”. ' +
        pronoun +
        ' marks the person who likes it. Use place for one thing and plac for several.',
    })
  }
  const phrase = expressionGloss(text)
  if (phrase)
    points.push({
      form: word,
      why:
        'Read this expression as a unit meaning “' +
        phrase.meaning +
        '”.' +
        (phrase.literal ? ' Literally, “' + phrase.literal + '”.' : ''),
    })
  if (hints.has(word) && !like) points.push({ form: word, why: hints.get(word)! })
  if (
    !hints.has(word) &&
    entries.length &&
    (!points.length || (like && !like.split(' ').includes(word)))
  ) {
    const analyses = entries.map((e) => morphology(e, word, prev, next)).filter((p): p is Point => !!p)
    const compound = analyses.find((a) => a.form.includes(' '))
    if (compound) points.push(compound)
    else if (analyses.length) {
      const options = [...new Map(analyses.map((a) => [a.why, a])).values()]
      for (const point of options.slice(0, 2))
        points.push(options.length > 1 ? { ...point, why: 'Possible reading · ' + point.why } : point)
    }
  }
  const article = /(?:^| )(un|o|niște) ([a-zăâîșț]+)$/u.exec((prev + ' ' + word).trim())
  if (article && entries.some((e) => ['m', 'n', 'f', 'noun'].includes(e.kind))) {
    const form = article[1]
    points.push({
      form: form + ' ' + word,
      why:
        form === 'niște'
          ? 'Niște works like “some” with plurals and quantities.'
          : 'The indefinite article ' +
            form +
            ' goes before a ' +
            (form === 'o' ? 'feminine' : 'masculine or neuter') +
            ' singular noun.',
    })
  }
  if (!points.length && word.includes(' ')) {
    const form =
      /(?:^| )((?:am|ai|a|ați|au) (?:[a-zăâîșț]+(?:at|it|ut|ât)|mers|fost|spus|scris|pus|luat))(?= |$)/u.exec(
        word,
      )?.[1]
    if (form)
      points.push({ form, why: 'This looks like the compound past. ' + tenseGuide['Compound past'] })
  }
  if (word.includes(' ') || !points.length) {
    for (const part of word.split(' ')) {
      if (points.length >= 3) break
      if (hints.has(part) && !points.some((p) => p.form.split(' ').includes(part)))
        points.push({ form: part, why: hints.get(part)! })
    }
  }
  return points
}

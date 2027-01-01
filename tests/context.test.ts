// Run with node_modules/.bin/tsx --test tests/context.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { normalize, story } from '../app/story'
import { parsePage, setTranslationOwner, cached, type Selection } from '../app/model'
import { matches, type Entry } from '../app/grammar'
import {
  alignedReading, inlineMeaning, markedReading, markedSentence, wordTarget, prepareLookup,
} from '../app/context'

function select(text: string, word: string, n = 0): Selection {
  const page = parsePage(text)
  const hit = page.words.filter((w) => w.key === normalize(word))[n]
  assert.ok(hit, word + ' in ' + text)
  return page.pick(hit.start)!
}

test('disambiguates repeated occurrences, including in the same sentence', () => {
  for (const [sentence, word, a, b] of [
    ['Eu vin cu o sticlă de vin.', 'vin', 'I’m coming', 'wine'],
    ['Vin cu vin.', 'vin', 'I’m coming', 'wine'],
    ['Copilul sare peste o pungă de sare.', 'sare', 'jumps', 'salt'],
    ['Stau pe o bancă în parc, apoi depun bani la bancă.', 'bancă', 'bench', 'bank'],
    ['Casa mare are vedere la mare.', 'mare', 'big', 'sea'],
    ['Noi purtăm haine noi.', 'noi', 'we', 'new'],
    ['Eu cer voie să privesc spre cer.', 'cer', 'ask for', 'sky'],
    ['La ora nouă primesc o rochie nouă.', 'nouă', 'nine', 'new'],
    ['Ea poartă o geacă și trece prin poartă.', 'poartă', 'wears', 'gate'],
  ]) {
    const lookups = [0, 1].map((n) => prepareLookup(select(sentence, word, n)))
    assert.deepEqual(lookups.map((l) => l.ready?.text), [a, b], sentence)
    assert.notEqual(lookups[0].target?.at, lookups[1].target?.at)
  }
})

test('local evidence disambiguates nouns, verbs and adjectives without requests', async () => {
  for (const [sentence, word, meaning] of [
    ['Adaug sare în supă.', 'sare', 'salt'],
    ['Pisica sare pe masă.', 'sare', 'jumps'],
    ['Am citit la o masă din lemn.', 'masă', 'table'],
    ['Masa a fost delicioasă.', 'masa', 'meal'],
    ['Masa corpului este de 70 kg.', 'masa', 'mass'],
    ['Am mâncat un măr.', 'măr', 'apple'],
    ['Mărul a înflorit în grădină.', 'mărul', 'apple tree'],
    ['Am doi copii mici.', 'copii', 'children'],
    ['Fac două copii ale documentului.', 'copii', 'copies'],
    ['Pune cheia în broască.', 'broască', 'lock'],
    ['O broască sare în apă.', 'broască', 'frog'],
    ['Am înotat în lac.', 'lac', 'lake'],
    ['Aplic lac pe lemn.', 'lac', 'varnish'],
    ['Plecăm în mai.', 'mai', 'May'],
    ['Ei vin mâine.', 'vin', 'they come'],
    [story, 'sare', 'jumps'],
    [story, 'masă', 'table'],
  ]) {
    const lookup = prepareLookup(select(sentence, word), undefined, true, async () => {
      throw Error('unexpected network request')
    })
    assert.equal(lookup.ready?.text, meaning, sentence)
    assert.equal((await lookup.resolve()).source, 'context')
  }
})

test('the exact saved occurrence is reusable without overriding another sense', () => {
  const sentence = 'Eu vin cu o sticlă de vin.'
  const selected = select(sentence, 'vin', 1)
  const card = { en: 'my favourite wine', context: selected.context, contextAt: selected.contextAt }
  assert.equal(prepareLookup(selected, card).ready?.text, card.en)
  assert.equal(prepareLookup(select(sentence, 'vin'), card).ready?.text, 'I’m coming')
  assert.equal(prepareLookup(select('Vin acasă.', 'vin'), card).ready?.text, 'I’m coming')
  assert.equal(prepareLookup(select('Vin acasă.', 'vin'), { en: 'wine', context: '' }).ready?.text, 'I’m coming')
})

test('an arbitrary word uses its own sentence and offset, with one request per active lookup', async () => {
  const sel = select('Altă propoziție!  „A găsit o cheie veche.” Alta.', 'cheie')
  const requests: string[] = []
  const lookup = prepareLookup(sel, undefined, true, async (q) => {
    requests.push(q)
    return '“He found an old ⟦key⟧.”'
  })
  assert.equal(requests.length, 0)
  assert.equal(lookup.target?.at, sel.context.indexOf('cheie'))
  const results = await Promise.all([lookup.resolve(), lookup.resolve()])
  assert.deepEqual(requests, ['„A găsit o ⟦cheie⟧ veche.”'])
  assert.deepEqual(results[0], { text: 'key', source: 'suggestion', english: '“He found an old key.”' })
  assert.equal(results[0], results[1])
})

test('provider answers are isolated by sentence and occurrence, not the standalone word', async (t) => {
  const sent: string[] = []
  t.mock.method(globalThis, 'fetch', async (_url: unknown, options?: RequestInit) => {
    const { q } = JSON.parse(String(options?.body))
    sent.push(q)
    const answer = q.startsWith('Prima ⟦') ? 'The first ⟦sheet⟧ and the second leaf.'
      : q.startsWith('Prima ') ? 'The first sheet and the second ⟦leaf⟧.'
        : 'I wrote on a ⟦page⟧.'
    return Response.json({ answer, expires: Date.now() + 60000 })
  })
  setTranslationOwner('context-test')
  const text = 'Prima foaie și a doua foaie.'
  const get = (s: string, n = 0) => prepareLookup(select(s, 'foaie', n)).resolve()
  assert.equal((await get(text)).text, 'sheet')
  assert.equal((await get(text, 1)).text, 'leaf')
  assert.equal((await get('Am scris pe o foaie.')).text, 'page')
  assert.equal((await get(text)).text, 'sheet')
  assert.deepEqual(sent, ['Prima ⟦foaie⟧ și a doua foaie.', 'Prima foaie și a doua ⟦foaie⟧.', 'Am scris pe o ⟦foaie⟧.'])
  assert.equal(cached('foaie'), '')
  assert.equal(cached(text), '')
  setTranslationOwner('')
})

test('a stripped marker requires independent evidence for a unique match', () => {
  const target = wordTarget(select('Este o bancă.', 'bancă'))!
  assert.equal(alignedReading(target, 'It is a bench.')?.text, 'bench')
  assert.equal(alignedReading(target, 'A bench by the bank.'), undefined)
  assert.equal(alignedReading(target, 'There is a banker.'), undefined)
  const twice = wordTarget(select('O bancă și o bancă.', 'bancă', 1))!
  assert.equal(alignedReading(twice, 'A bench and a bench.'), undefined)
  for (const malformed of [
    'It is a bench.', 'It is ⟦a bench.', '⟦It is a bench⟧.', 'It is ⟦⟧.',
    'It is a ⟦bancă⟧.', 'It ⟦is⟧ a ⟦bench⟧.', 'It is ⟦<b>bench</b>⟧.',
  ]) assert.equal(markedReading(target, malformed), undefined)
})

test('an unreliable response falls back to the word with a clear label', async () => {
  const sel = select('A găsit o cheie.', 'cheie')
  const seen: string[] = []
  const lookup = prepareLookup(sel, undefined, true, async (s) => {
    seen.push(s)
    return s.includes('⟦') ? 'They found ⟦a key.' : 'key'
  })
  assert.deepEqual(await lookup.resolve(), { text: 'key', source: 'general' })
  assert.deepEqual(seen, ['A găsit o ⟦cheie⟧.', 'cheie'])
  const offline = prepareLookup(sel, { en: 'saved key', context: '' }, true, async () => {
    throw Error('offline')
  })
  assert.deepEqual(await offline.resolve(), { text: 'saved key', source: 'saved' })
})

test('disabling online context sends no adjacent words and keeps local readings', async () => {
  const sent: string[] = []
  const read = async (q: string) => { sent.push(q); return 'envelope' }
  const lookup = prepareLookup(select('Ia un plic verde.', 'plic'), undefined, false, read)
  assert.equal((await lookup.resolve()).text, 'envelope')
  const local = prepareLookup(select('Adaug sare în supă.', 'sare'), undefined, false, read)
  assert.equal((await local.resolve()).text, 'salt')
  assert.deepEqual(sent, ['plic'])
})

test('phrases, whole sentences, single-word texts and numbers keep their existing behaviour', () => {
  const page = parsePage('Mi-am dat seama. Am 1.250,50 lei.')
  const phrase = page.pick(0, page.words[2].start)!
  assert.equal(prepareLookup(phrase).ready?.text, 'I realised')
  assert.equal(wordTarget(phrase), undefined)
  assert.equal(wordTarget(page.pick(0, 0, true)!), undefined)
  assert.equal(wordTarget(select('Salut!', 'salut')), undefined)
  assert.equal(prepareLookup(page.pick(page.words[4].start)!).ready?.text, '1.250,50')
})

test('a long UTF-8 sentence is cropped on word boundaries around the correct occurrence', () => {
  const text = 'zăpadă '.repeat(130) + 'fulg ' + 'țară '.repeat(100)
  const target = wordTarget(select(text, 'fulg'))!
  const marked = markedSentence(target)!
  assert.ok(Buffer.byteLength(marked) <= 495)
  assert.match(marked, /^(zăpadă )+⟦fulg⟧( țară)+$/)
  assert.equal(markedSentence({ ...target, sentence: '⟦text⟧' }), undefined)
})

test('the grammar panel agrees with the resolved meaning for nouns and verbs', () => {
  const entries = JSON.parse(readFileSync('public/forms/115.json', 'utf8')) as Entry[]
  for (const [sentence, kind] of [['Ea sare în apă.', 'verb'], ['Pun sare în supă.', 'f']]) {
    const en = prepareLookup(select(sentence, 'sare')).ready!.text
    assert.deepEqual(matches(entries, 'sare', sentence, en).map((w) => w.kind), [kind])
  }
})

test('inline translations follow the selected occurrence and keep multi-word meanings intact', () => {
  const page = parsePage('Vin cu o sticlă de vin.')
  const [a, b] = [page.words[0], page.words.at(-1)!].map((w) => page.pick(w.start)!)
  assert.equal(inlineMeaning(a, prepareLookup(a).ready), 'I’m coming')
  assert.equal(inlineMeaning(b, prepareLookup(b).ready), 'wine')
  assert.equal(inlineMeaning(a, { source: 'suggestion', text: 'I come', english: 'I come with a bottle of wine.' }), 'I come')
  assert.equal(inlineMeaning(a, { source: 'saved', text: 'I will come' }), 'I will come')
})

test('the inline label uses one short gloss and leaves the full card unchanged', () => {
  const selection = select('Liniștită', 'liniștită')
  const reading = prepareLookup(selection).ready!
  assert.equal(inlineMeaning(selection, reading), 'quiet')
  assert.equal(reading.text, 'quiet, peaceful')
  for (const text of ['quiet / peaceful', 'quiet; peaceful', 'quiet — as in a town', 'quiet\nnotes']) {
    assert.equal(inlineMeaning(selection, { text, source: 'saved' }), 'quiet')
  }
  assert.equal(inlineMeaning(selection, { text: 'a very long explanation on a card', source: 'saved' }), '')
  assert.equal(inlineMeaning(selection, { text: 'a'.repeat(71), source: 'saved' }), '')
})

test('pending, phrase, full-sentence and cleared selections do not create inline labels', () => {
  const page = parsePage('Mi-am dat seama.')
  const result = { source: 'selection' as const, text: 'I realised' }
  assert.equal(inlineMeaning(null, result), '')
  assert.equal(inlineMeaning(page.pick(0)), '')
  assert.equal(inlineMeaning(page.pick(0, page.words.at(-1)!.start), result), '')
  assert.equal(inlineMeaning(page.pick(0, 0, true), result), '')
  assert.equal(inlineMeaning(page.pick(page.words[2].start), { source: 'saved', text: 'notice' }), 'notice')
})

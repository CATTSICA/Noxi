// Run with node_modules/.bin/tsx --test tests/expressions.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'
import { parsePage, cached, translate } from '../app/model'
import { scanExpressions, expressionGloss } from '../app/expressions'
import { phrasebook } from '../app/phrasebook'
import { story, normalize } from '../app/story'

function scan(
  text: string,
  saved: { text: string; level: number }[] = [],
  ignored = new Map<string, string>(),
  enabled = true,
) {
  const page = parsePage(text)
  const result = scanExpressions(text, page.words, saved, ignored, enabled)
  const picks = [...new Set(result.expressions.values())]
    .sort((a, b) => a.first.start - b.first.start)
    .map(({ first, last }) => page.pick(first.start, last.start)!)
  return { ...result, ...page, picks }
}

test('every phrasebook form is selectable as one span with its own local meaning', () => {
  for (const [form, entry] of phrasebook) {
    assert.equal(form, normalize(form))
    const { picks, expressions, words } = scan(form)
    assert.ok(words.length >= 2, form)
    assert.deepEqual(picks.map((p) => p.q), [form])
    for (const w of words) assert.equal(expressions.get(w.start), expressions.get(0), form)
    assert.equal(cached(form), entry.meaning)
  }
})

test('recognition preserves exact characters, repeated occurrences, offsets and sentence context', () => {
  const text = '📖 „Mi‑am  dat seama!” Apoi mi-am dat seama din nou.'
  const { picks, pick } = scan(text)
  assert.deepEqual(picks.map((p) => p.q), ['Mi‑am  dat seama', 'mi-am dat seama', 'din nou'])
  assert.equal(picks[1].context, 'Apoi mi-am dat seama din nou.')
  for (const p of picks) assert.equal(text.slice(p.start, p.end), p.q)
  assert.equal(pick(text.indexOf('seama'))?.q, 'seama')
  assert.equal(pick(text.indexOf('seama'), text.indexOf('dat'))?.q, 'dat seama')
})

test('common spelling variants use the local gloss without a request', async (t) => {
  const request = t.mock.method(globalThis, 'fetch', async () => { throw Error('offline') })
  for (const q of ['ÎMI PARE RĂU', 'imi pare rau', 'Îmi\u00a0pare rau', 'Îmi pare rău'.normalize('NFD')]) {
    assert.equal(scan(q).picks[0]?.q, q)
    assert.equal(await translate(q), 'I’m sorry')
  }
  assert.equal(await translate('„MI‑AM DAT SEAMA!”'), 'I realised')
  assert.equal(await translate('Şi-a dat seama'), 'he or she realised')
  assert.equal(await translate('Ți-ai dat seama?'), 'you realised')
  assert.equal(await translate('A plouat cu galeata.'), 'it poured with rain')
  assert.equal(request.mock.callCount(), 0)
})

test('chooses the longest non-overlapping expressions, including a negation', () => {
  const text = 'Nu mi-am dat seama că nu are rost. Mi-e dor de tine! Din când în când.'
  assert.deepEqual(scan(text).picks.map((p) => p.q), [
    'Nu mi-am dat seama', 'nu are rost', 'Mi-e dor de tine', 'Din când în când',
  ])
  assert.equal(cached('Nu mi-am dat seama'), 'I didn’t realise')
  assert.equal(cached('Mi-e dor de tine!'), 'I miss you')
})

test('never crosses a separator or mistakes a substring for a complete word', () => {
  for (const gap of ['. ', '? ', '! ', '… ', ', ', ' — ', '\n', '\n\n', ' „', ' / ', ': ']) {
    const text = 'de' + gap + 'fapt'
    assert.equal(scan(text).expressions.size, 0, text)
    assert.equal(expressionGloss(text), undefined)
  }
  assert.equal(scan('De fapte bune. Anume de faptă. O pisică neagră.').picks.length, 0)
  assert.equal(expressionGloss('face fața'), undefined)
  assert.equal(expressionGloss('I read a book'), undefined)
})

test('idiomatic meaning comes first and the literal gloss is separate', () => {
  const { expressions, picks } = scan('El a frecat menta și apoi a bătut câmpii.')
  assert.deepEqual(picks.map((p) => p.q), ['a frecat menta', 'a bătut câmpii'])
  const match = expressions.get(picks[0].start)!
  assert.equal(match.kind, 'Idiom')
  assert.equal(match.literal, 'to rub mint')
  assert.match(cached(picks[0].q), /waste time/)
  assert.match(cached(picks[1].q), /talk nonsense/)
})

test('short saved phrases are recognised, ignored phrases and long passages do not take over a tap', () => {
  const saved = [{ text: 'carte verde', level: 4 }]
  const text = 'O carte verde. Carte, verde. Carte verde!'
  const { picks, levels, expressions } = scan(text, saved)
  assert.deepEqual(picks.map((p) => p.q), ['carte verde', 'Carte verde'])
  assert.equal(levels.size, 4)
  assert.equal(expressions.get(2)?.kind, 'Saved phrase')
  assert.equal(levels.get(2), 4)
  assert.equal(scan(text, saved, new Map([['carte verde', 'Carte verde']])).picks.length, 0)
  assert.equal(scan('De fapt.', [], new Map([['de fapt', 'De fapt']])).picks.length, 0)
  const long = 'Ana are o carte verde cu multe pagini groase'
  const result = scan(long, [{ text: long, level: 2 }])
  assert.equal(result.expressions.size, 0)
  assert.equal(result.levels.size, 9)
  const off = scan('De fapt o carte verde', saved, new Map(), false)
  assert.equal(off.expressions.size, 0)
  assert.equal(off.levels.size, 2)
})

test('the included story contains useful matches without grouping ordinary noun phrases', () => {
  const recognised = scan(story).picks.map((p) => p.q)
  for (const phrase of ['să prindă viață', 'În drum spre', 'cu voce tare', 'ai grijă'])
    assert.ok(recognised.includes(phrase))
  assert.ok(!recognised.includes('o pisică neagră'))
})

test('long passages keep an idiom intact across the provider byte limit', async (t) => {
  const requests: string[] = []
  t.mock.method(globalThis, 'fetch', async (_url: unknown, options?: RequestInit) => {
    const { q } = JSON.parse(String(options?.body))
    requests.push(q)
    return Response.json({ answer: 'OK', expires: Date.now() + 60000 })
  })
  // 485 bytes before the quote. Splitting one word at a time would
  // separate "mi-am" from "dat seama".
  const input = 'măr '.repeat(97) + '„mi-am dat seama” când am ajuns acasă.'
  await translate(input)
  assert.equal(requests.length, 2)
  assert.ok(requests.every((q) => Buffer.byteLength(q) <= 495))
  assert.ok(requests[1].startsWith('„mi-am dat seama”'))
  assert.equal(requests.join(' '), input)
})

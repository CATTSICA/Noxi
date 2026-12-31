// Run with node_modules/.bin/tsx --test tests/*.test.*
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { zipSync } from 'fflate'
import { assemble, readEpub } from '../app/epub.ts'
import { splitPages, validChapters } from '../app/model.ts'
import { sampleBook } from './epub-fixture.mjs'

const { window } = new JSDOM()
Object.assign(globalThis, { document: window.document, DOMParser: window.DOMParser })

for (const version of [2, 3])
  test(
    'EPUB ' + version + ' keeps the cover, creators, reading order and nested links',
    async () => {
      const data = readEpub(sampleBook(version))
      assert.equal(data.title, 'Drumuri și păduri')
      assert.equal(data.author, 'Ana Radu, Ion Stan')
      assert.equal(data.description, 'Un drum.\nO poveste.')
      assert.equal(data.cover.type, 'image/png')
      assert.deepEqual(
        Buffer.from(await data.cover.arrayBuffer()),
        readFileSync('public/apple.png'),
      )
      assert.deepEqual(data.sections, [
        { title: 'Începutul', depth: 0, text: 'Începutul\n\nÎntr-o zi de vară.' },
        { title: 'Pădurea', depth: 1, text: 'O cale prin pădure.' },
        { title: 'Sfârșitul', depth: 0, text: 'Acasă din nou.\n\nCluj.' },
      ])
    },
  )

test('recalculates chapter offsets after edits and keeps pagination inside each chapter', () => {
  const sections = readEpub(sampleBook()).sections
  sections[0].text = '  ' + 'O carte nouă. '.repeat(590) + '\n\n\nUltima frază.'
  const { body, chapters } = assemble(sections)
  assert.ok(validChapters(chapters, body.length))
  const starts = []
  const pages = splitPages(body, starts, chapters)
  assert.ok(pages.length > 3)
  for (const c of chapters) assert.ok(starts.includes(c.at))
  assert.equal(pages.at(-2), sections[1].text)
  assert.equal(pages.at(-1), sections[2].text)
  assert.equal(pages.join(' ').replace(/\s+/gu, ' '), body.replace(/\s+/gu, ' '))
  assert.ok(!validChapters(chapters.reverse(), body.length))
})

test('uses spine headings when optional metadata, cover and contents are missing', () => {
  const data = readEpub(
    sampleBook(3, {
      'Book/package.opf': (s) =>
        s
          .replace(/<metadata[^>]*>[\s\S]*?<\/metadata>/, '<metadata/>')
          .replace(/<item id="(?:nav|art)"[^>]*>/g, ''),
    }),
  )
  assert.equal(data.title, '')
  assert.equal(data.cover, undefined)
  assert.equal(data.sections[0].title, 'Începutul')
  assert.equal(data.sections[1].title, 'Chapter 2')
})

test('rejects invalid archives and books without readable content', () => {
  assert.throws(() => readEpub(zipSync({})), /package/)
  assert.throws(
    () =>
      readEpub(
        sampleBook(3, {
          'Book/Text/one 1.xhtml': () => '<html/>',
          'Book/Text/two.xhtml': () => '<html/>',
        }),
      ),
    /readable text/,
  )
})

test('detects sections in a single document without a table of contents', () => {
  const data = readEpub(
    sampleBook(3, {
      'Book/package.opf': (s) =>
        s.replace(/<metadata[^>]*>[\s\S]*?<\/metadata>/, '').replace(/<item id="nav"[^>]*>/, ''),
      'Book/Text/one 1.xhtml': () =>
        '<html><body><h1>Unu</h1><p>Partea întâi.</p><h2>Doi</h2><p>Partea a doua.</p></body></html>',
    }),
  )
  assert.deepEqual(
    data.sections.slice(0, 2).map((s) => [s.title, s.depth]),
    [
      ['Unu', 0],
      ['Doi', 1],
    ],
  )
  assert.equal(data.author, '')
})

test('follows EPUB 2 guide links to a raster cover inside an SVG wrapper', async () => {
  const data = readEpub(
    sampleBook(2, {
      'Book/package.opf': (s) =>
        s
          .replace('<meta name="cover" content="art"/>', '')
          .replace(
            '</package>',
            '<guide><reference type="cover" href="Text/art.xhtml"/></guide></package>',
          ),
      'Book/Text/art.xhtml': () =>
        '<html xmlns:xlink="http://www.w3.org/1999/xlink"><body><svg><image xlink:href="../Images/ilustrație%201.png"/></svg></body></html>',
    }),
  )
  assert.deepEqual(Buffer.from(await data.cover.arrayBuffer()), readFileSync('public/apple.png'))
})

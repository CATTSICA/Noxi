'use client'
import { useState } from 'react'
import { Download, FileSpreadsheet, Layers } from 'lucide-react'
import { day, levels, type Book, type Vocab } from './model'
import { Dialog } from './noxi'

function csvCell(value: string | number) {
  const raw = String(value)
  const plain = /^\s*[=+@-]/.test(raw) ? "'" + raw : raw
  return '"' + plain.replaceAll('"', '""') + '"'
}
export function exportText(words: Vocab[], books: Book[], simple: boolean) {
  const names = new Map(books.map((b) => [b.id, b.title]))
  const all = [...words].sort((a, b) => a.text.localeCompare(b.text, 'ro'))
  if (simple)
    return all
      .map((w) => [w.text, w.en].map((s) => s.replace(/[\t\r\n]+/g, ' ')).join('\t'))
      .join('\r\n')
  const iso = (n: number) => (n ? new Date(n).toISOString() : '')
  const rows = [
    [
      'Romanian',
      'English',
      'Level',
      'Familiarity',
      'Context',
      'Source',
      'Reviews',
      'Next review (UTC)',
      'Added (UTC)',
      'Updated (UTC)',
    ],
    ...all.map((w) => [
      w.text,
      w.en,
      w.level,
      levels[w.level],
      w.context,
      names.get(w.book) || '',
      w.reviews,
      iso(w.due),
      iso(w.created),
      iso(w.updated),
    ]),
  ]
  return '\ufeff' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n')
}
export function ExportWords({ words, books }: { words: Vocab[]; books: Book[] }) {
  const [open, show] = useState(false)
  function download(simple: boolean) {
    const content = exportText(words, books, simple)
    const a = document.createElement('a')
    a.href = URL.createObjectURL(
      new Blob([content], {
        type: (simple ? 'text/tab-separated-values' : 'text/csv') + ';charset=utf-8',
      }),
    )
    a.download = 'Noxi-vocabulary-' + day() + (simple ? '.tsv' : '.csv')
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 60000)
    show(false)
  }
  return (
    <>
      <button className="outline" disabled={!words.length} onClick={() => show(true)}>
        <Download />
        Export all
      </button>
      {open && (
        <Dialog title="Export vocabulary" close={() => show(false)}>
          <p>
            Includes all {words.length} saved {words.length === 1 ? 'entry' : 'entries'} across every
            level, including phrases and sentences. Filters won’t limit the export.
          </p>
          <button className="exportOption" onClick={() => download(false)}>
            <FileSpreadsheet />
            <span>
              Download CSV
              <small>
                Romanian, English, familiarity, context, source and review details for spreadsheets.
              </small>
            </span>
            <Download />
          </button>
          <button className="exportOption" onClick={() => download(true)}>
            <Layers />
            <span>
              Download TSV
              <small>
                Two columns for flashcard apps such as Anki. Romanian on the front and English on the
                back.
              </small>
            </span>
            <Download />
          </button>
        </Dialog>
      )}
    </>
  )
}

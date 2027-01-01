'use client'
import { ShortcutHelp } from './shortcut-help'
import { LoadingCat } from './motion'
import { fromBrowser, isPublic } from './article'
import { useState, useRef } from 'react'
import { ChevronDown, FileUp, Link2, TextCursorInput } from 'lucide-react'
import { Dialog } from './noxi'
import { useBookDetails } from './book-details'
import { useOrganisation } from './shelf'
import type { Cloud } from './sync'
import { post, type Book } from './model'
import { assemble, readEpub, type Section } from './epub'
async function pdf(file: File, tick: (s: string) => void) {
  const lib = await import('pdfjs-dist/legacy/build/pdf.mjs')
  lib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs'
  const doc = await lib.getDocument({
    data: await file.arrayBuffer(),
    isEvalSupported: false,
    useSystemFonts: true,
  }).promise
  const pages: string[] = []
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      tick('Reading page ' + i + ' of ' + doc.numPages)
      const pg = await doc.getPage(i),
        data = await pg.getTextContent()
      let text = '',
        prevY = 0,
        lastHeight = 12
      for (const it of data.items) {
        if (!('str' in it)) continue
        const y = it.transform[5]
        if (prevY && Math.abs(prevY - y) > lastHeight * 1.7 && text.trim()) text += '\n\n'
        else if (
          text &&
          !/\s$/.test(text) &&
          it.str &&
          !/^\s|^[,.?!;:]/.test(it.str) &&
          Math.abs(prevY - y) > lastHeight * 0.5
        )
          text += ' '
        text += it.str
        if (it.hasEOL) text += ' '
        if (it.height > 0) lastHeight = it.height
        prevY = y
      }
      pages.push(
        text
          .replace(/(\p{L})-\s+(\p{Ll})/gu, '$1$2')
          .replace(/[^\S\n]+/g, ' ')
          .trim(),
      )
      pg.cleanup()
    }
  } finally {
    await doc.destroy()
  }
  if (!pages.join('').trim())
    throw Error('This PDF has no selectable text. Use a PDF with a text layer, or paste its text.')
  return pages.join('\n\n')
}
export default function Importer({
  article,
  cloud,
  books,
  folder,
  close,
  done,
}: {
  article?: string
  close: () => void
  cloud: Cloud
  books: Book[]
  folder: string
  done: (b: Book, s: string) => void
}) {
  const [tab, set] = useState(article !== undefined ? 'Website' : 'File'),
    [kind, type] = useState('Text'),
    [url, link] = useState(article || ''),
    [body, text] = useState(''),
    [err, error] = useState(article === '' ? 'This shared link is invalid. Enter a public article URL.' : ''),
    [busy, wait] = useState('')
  const [sections, setSections] = useState<Section[]>([])
  const [chapter, chooseChapter] = useState(0)
  const hasContent = !!body || sections.length > 0
  const details = useBookDetails()
  function reset() {
    text('')
    setSections([])
    chooseChapter(0)
    details.reset()
    error('')
    type('Text')
  }
  const { name, title } = details
  const organisation = useOrganisation(cloud, books, { folder, tags: [] })
  const source = useRef<HTMLInputElement>(null)
  async function read(file: File) {
    if (file.size > 50000000) {
      error('Please choose a file smaller than 50 MB.')
      return
    }
    error('')
    wait('Reading file…')
    try {
      const ext = file.name.split('.').pop()?.toLowerCase()
      if (!ext || !['epub', 'pdf', 'txt'].includes(ext))
        throw Error('Choose a PDF, EPUB or TXT file.')
      const fallback = file.name.replace(/\.[^.]+$/, '').slice(0, 200)
      if (ext === 'epub') {
        const data = readEpub(new Uint8Array(await file.arrayBuffer()))
        await details.loadEpub({ ...data, title: data.title || fallback })
        setSections(data.sections)
      } else {
        const value = ext === 'pdf' ? await pdf(file, wait) : await file.text()
        name(fallback)
        text(value)
      }
      type(ext === 'txt' ? 'Text' : ext.toUpperCase())
    } catch (e) {
      error('Couldn’t open this file. ' + (e as Error).message)
    } finally {
      wait('')
      if (source.current) source.current.value = ''
    }
  }
  async function fetchPage() {
    wait('Getting article…')
    error('')
    try {
      const address = new URL(
        /^https?:\/\//i.test(url.trim()) ? url.trim() : 'https://' + url.trim(),
      )
      if (!isPublic(address)) throw Error('Use a public article URL starting with https://')
      const r = await post<{ title: string; body: string }>('web', { url: address.href }).catch(
        async (e) => {
          try {
            return await fromBrowser(address)
          } catch {
            throw e
          }
        },
      )
      name(r.title)
      text(r.body)
      type('Website')
    } catch (e) {
      error((e as Error).message)
    } finally {
      wait('')
    }
  }
  async function save() {
    const epub = sections.length ? assemble(sections) : undefined
    const clean =
      epub?.body ??
      body
        .replace(/\r\n?/g, '\n')
        .replace(/\n\s*\n/g, '\n\n')
        .replace(/\u0000/g, '')
        .trim()
    if (!/[\p{L}]/u.test(clean)) return error('Add some readable text first.')
    if (clean.length > 4000000)
      return error(
        'Choose up to 4 million characters per import. You can split longer books by chapter.',
      )
    wait('Saving to library…')
    error('')
    try {
      const b = await post<Book>(
        'books',
        {
          ...details.data,
          body: clean,
          chapters: epub?.chapters,
          title: title.trim() || clean.slice(0, 56).split('\n')[0],
          kind,
        },
        60000,
      )
      organisation.save(b.id)
      done(b, clean)
    } catch (e) {
      error((e as Error).message)
    } finally {
      wait('')
    }
  }
  return (
    <Dialog
      title="Import text"
      close={() => {
        if (!busy.startsWith('Saving')) close()
      }}
    >
      <div className="tabs">
        {(
          [
            ['File', FileUp],
            ['Website', Link2],
            ['Text', TextCursorInput],
          ] as const
        ).map(([v, Icon]) => (
          <button
            key={v}
            disabled={!!busy || details.preparing}
            className={v === tab ? 'active' : ''}
            onClick={() => {
              if (tab === v) return
              set(v)
              reset()
            }}
          >
            <Icon />
            {v}
          </button>
        ))}
      </div>
      {tab === 'File' && !hasContent && (
        <>
          <input
            hidden
            ref={source}
            type="file"
            accept=".pdf,.txt,.epub"
            onChange={(e) => e.target.files?.[0] && read(e.target.files[0])}
          />
          <button
            disabled={!!busy || details.preparing}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              if (!busy && e.dataTransfer.files[0]) read(e.dataTransfer.files[0])
            }}
            className="drop"
            onClick={() => source.current?.click()}
          >
            <FileUp size={34} />
            Choose a file<small>Text-based PDF, DRM-free EPUB or TXT · Up to 50 MB</small>
          </button>
        </>
      )}
      {tab === 'Website' && !body && (
        <>
          <label className="field">
            Article link
            <input
              type="url"
              disabled={!!busy}
              placeholder="https://…"
              value={url}
              onChange={(e) => link(e.target.value)}
              onKeyDown={(e) => {
                if (!busy && url && e.key === 'Enter') fetchPage()
              }}
            />
          </label>
          <button className="primary" disabled={!url || !!busy} onClick={fetchPage}>
            Get article
          </button>
          <small>
            Use a public page. For sites that block imports, paste the article in the Text tab.
          </small>
          <ShortcutHelp />
        </>
      )}
      {(tab === 'Text' || hasContent) && (
        <>
          <fieldset className="bookEditor" disabled={!!busy}>
            {details.fields}
          </fieldset>
          {!!sections.length && (
            <label className="field">
              Chapters ({sections.length})
              <span className="chapterSelect">
                <select
                  value={chapter}
                  disabled={!!busy}
                  aria-label="Preview chapter"
                  onChange={(e) => chooseChapter(Number(e.target.value))}
                >
                  {sections.map((s, i) => (
                    <option key={i} value={i}>
                      {'  '.repeat(s.depth)}
                      {i + 1}. {s.title}
                    </option>
                  ))}
                </select>
                <ChevronDown size={17} />
              </span>
            </label>
          )}
          <label className="field">
            {sections.length ? 'Chapter text' : 'Romanian text'}
            <textarea
              lang="ro"
              rows={tab === 'Text' ? 6 : 4}
              placeholder="Paste or type Romanian here…"
              key={chapter}
              value={sections[chapter]?.text ?? body}
              disabled={!!busy}
              onChange={(e) => {
                const value = e.target.value
                if (!sections.length) text(value)
                else
                  setSections(sections.map((s, i) => (i === chapter ? { ...s, text: value } : s)))
              }}
            />
          </label>
          <details className="organiseImport" open={!!cloud.db[`folder:${folder}`] || undefined}>
            <summary>Folder &amp; tags</summary>
            {organisation.fields}
          </details>
          <div className="row spread">
            {tab !== 'Text' && (
              <button className="link" disabled={!!busy || details.preparing} onClick={reset}>
                Choose another
              </button>
            )}
            <button
              className="primary"
              disabled={
                (!body.trim() && !sections.some((s) => s.text.trim())) ||
                !!busy ||
                details.preparing ||
                organisation.invalid
              }
              onClick={save}
            >
              Save and read
            </button>
          </div>
        </>
      )}
      {err && (
        <p className="error" role="alert">
          {err}
        </p>
      )}
      {busy && (
        <div className="row importStatus" role="status">
          <LoadingCat />
          {busy}
        </div>
      )}
      <small>
        Noxi saves the text, book details, cover and available chapters. Untranslated selections go
        to MyMemory when you translate.
      </small>
    </Dialog>
  )
}

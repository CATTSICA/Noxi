'use client'
import type { PWA } from './pwa'
import { bookPress } from './touch-actions'
import { ReadingCompletion } from './reading-completion'
import { Count, Placeholder } from './motion'
import { useMemo, useState } from 'react'
import {
  Bookmark,
  MoreHorizontal, ArrowDownToLine,
  FileText,
  Globe2,
  Trash2,
  Book,
  BookOpen,
  Library,
  Folder,
  FolderOpen,
  FolderPlus,
  Pencil,
  Tags,
  ChevronDown,
  ArrowDownWideNarrow,
  Inbox,
  Tag,
  X,
} from 'lucide-react'
import { useText, forgetText, Dialog, Empty, SearchBox, type Shared } from './noxi'
import { useBookDetails, coverSrc } from './book-details'
import { normalize } from './story'
import { post, counts, coverage, splitPages, bookmarkPercent, type Book as Doc } from './model'
import {
  foldersFor,
  shelfFor,
  tagsFor,
  useOrganisation,
  checkName,
  keyFor,
  type Folder as Collection,
} from './shelf'

const kinds = ['Website', 'PDF', 'Text', 'EPUB']
const source = (book: Doc) => (kinds.includes(book.kind) ? book.kind : 'Text')
const ordering = ['Recently read', 'Date added', 'Title A–Z', 'Source type']
type LibraryProps = Shared & { folder: string; setFolder: (id: string) => void }

function FolderDialog({
  p,
  existing,
  close,
  select,
}: {
  p: LibraryProps
  existing?: Collection
  close: () => void
  select: (id: string) => void
}) {
  const [name, set] = useState(existing?.name || ''),
    [removing, remove] = useState(false)
  const { db, write } = p.cloud
  const error = checkName(name, foldersFor(db), existing?.id)
  function save() {
    if (error) return
    const id = existing?.id || crypto.randomUUID()
    write(`folder:${id}`, name.trim())
    select(id)
    close()
    p.toast(existing ? 'Folder renamed' : 'Folder created', true)
  }
  if (removing && existing)
    return (
      <Dialog title="Delete folder?" close={close}>
        <p>
          Texts in “{existing.name}” will move to Unfiled. Their tags, notes, bookmarks and reading
          progress will stay intact.
        </p>
        <div className="row end">
          <button className="outline" onClick={() => remove(false)}>
            Cancel
          </button>
          <button
            className="primary danger"
            onClick={() => {
              write(`folder:${existing.id}`, null)
              select('')
              close()
              p.toast('Folder removed')
            }}
          >
            Delete folder
          </button>
        </div>
      </Dialog>
    )
  return (
    <Dialog title={existing ? 'Edit folder' : 'New folder'} close={close}>
      <form
        className="shelfFields"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <label className="field">
          Folder name
          <input
            value={name}
            onChange={(e) => set(e.target.value)}
            maxLength={70}
            placeholder="e.g. Short stories"
            data-initial-focus
          />
        </label>
        {name && error && <small className="error">{error}</small>}
        <div className="row end folderDialogActions">
          {existing && (
            <button className="link error" type="button" onClick={() => remove(true)}>
              <Trash2 />
              Delete folder
            </button>
          )}
          <button type="button" className="outline" onClick={close}>
            Cancel
          </button>
          <button className="primary" type="submit" disabled={!!error}>
            {existing ? 'Save' : 'Create folder'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
function OrganiseDialog({ book, p, close }: { book: Doc; p: Shared; close: () => void }) {
  const edit = useOrganisation(p.cloud, p.books, shelfFor(p.cloud.db, book.id))
  const details = useBookDetails(book)
  const [saving, wait] = useState(false),
    [error, fail] = useState('')
  const custom = book.id !== 'cluj'
  async function save() {
    wait(true)
    fail('')
    try {
      if (custom && details.changed) {
        const updated = await post<Doc>(
          'books',
          { editId: book.id, version: book.updated || book.created, ...details.data },
          60000,
        )
        p.cloud.write(`book:${book.id}`, updated)
      }
      edit.save(book.id)
      close()
      p.toast('Library updated', true)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <Dialog
      title="Organise text"
      close={() => {
        if (!saving) close()
      }}
    >
      <fieldset className="bookEditor" disabled={saving}>
        {custom ? details.fields : <p className="editTitle">{book.title}</p>}
        {edit.fields}
      </fieldset>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="row end">
        <button className="outline" disabled={saving} onClick={close}>
          Cancel
        </button>
        <button
          className="primary"
          disabled={saving || details.preparing || edit.invalid || !details.title.trim()}
          onClick={save}
        >
          {saving ? 'Saving…' : 'Save changes'}
        </button>
      </div>
    </Dialog>
  )
}
export default function LibraryPage(p: LibraryProps) {
  const [q, set] = useState(''),
    [status, setStatus] = useState(''),
    [only, bookmarked] = useState(false),
    [del, confirm] = useState<Doc | null>(null),
    [busy, wait] = useState(false),
    [err, error] = useState('')
  const {
    cloud: { db, write },
    books,
    words,
  } = p
  const known = useMemo(
    () => new Set(words.filter((w) => w.level === 1).map((w) => normalize(w.text))),
    [words],
  )
  async function remove() {
    if (!del) return
    wait(true)
    error('')
    try {
      await post('books', { remove: del.id })
      forgetText(del.id)
      write(`finished:${del.id}`, null)
      write(`shelf:${del.id}`, null)
      write(`book:${del.id}`, null)
      if (db['current:id'] === del.id) write('current:id', null)
      confirm(null)
      p.toast('Text removed')
    } catch {
      error('Couldn’t remove this text. Please try again.')
    } finally {
      wait(false)
    }
  }
  const [edit, organise] = useState<Doc | null>(null),
    [folderDialog, manage] = useState<string | null>(null)
  const [kind, pick] = useState(''),
    [tag, chooseTag] = useState('')
  const sort = ordering.find((item) => item === db['prefs:libraryOrder']) || ordering[0]
  const folders = foldersFor(db),
    available = tagsFor(db, books)
  const activeTag = available.some((t) => keyFor(t) === tag) ? tag : ''
  const current = folders.find((f) => f.id === p.folder)
  const selected = current?.id ?? (p.folder === '' ? '' : '*')
  const filtered = !!(only || q || kind || activeTag || status)
  function reset() {
    bookmarked(false)
    setStatus('')
    set('')
    chooseTag('')
    pick('')
  }
  function select(id: string) {
    p.setFolder(id)
    reset()
  }
  const inFolder = new Map<string, number>()
  const recent = (b: Doc) => db[`pos:${b.id}`]?.when || b.created
  const visible = books
    .filter((b) => {
      const item = shelfFor(db, b.id)
      inFolder.set(item.folder, (inFolder.get(item.folder) || 0) + 1)
      return (
        (selected === '*' || selected === item.folder) &&
        (!kind || kind === source(b)) &&
        (!activeTag || item.tags.some((t) => keyFor(t) === activeTag)) &&
        (!only || db[`mark:${b.id}`]) &&
        (!status || (status === 'finished') === (db[`finished:${b.id}`] === true)) &&
        (!q || [b.title, b.author || '', ...item.tags].some((t) => keyFor(t).includes(keyFor(q))))
      )
    })
    .sort((a, b) => {
      if (sort === 'Source type') {
        const d = kinds.indexOf(source(a)) - kinds.indexOf(source(b))
        if (d) return d
      }
      if (sort === 'Title A–Z') return a.title.localeCompare(b.title, 'ro', { numeric: true })
      if (sort === 'Date added') return b.created - a.created
      return recent(b) - recent(a)
    })
  const folderToEdit = folders.find((f) => f.id === folderDialog)
  return (
    <div className="page libraryPage">
      <div className="row spread heading">
        <div>
          <h1>My library</h1>
          <p>
            {books.length} {books.length === 1 ? 'text' : 'texts'} · {folders.length}{' '}
            {folders.length === 1 ? 'folder' : 'folders'} · {available.length}{' '}
            {available.length === 1 ? 'tag' : 'tags'}
          </p>
        </div>
        <button className="outline newFolder" onClick={() => manage('')}>
          <FolderPlus />
          New folder
        </button>
      </div>
      <div className="folderRow" role="group" aria-label="Library folders">
        {[{ id: '*', name: 'All texts' }, ...folders, { id: '', name: 'Unfiled' }].map(
          ({ id, name }) => {
            const active = selected === id
            const Icon = id === '*' ? Library : !id ? Inbox : active ? FolderOpen : Folder
            return (
              <div key={id} className={'folderTab' + (active ? ' active' : '')}>
                <button onClick={() => p.setFolder(id)} aria-pressed={active} title={name}>
                  <Icon />
                  <span>{name}</span>
                  <small>{id === '*' ? books.length : inFolder.get(id) || 0}</small>
                </button>
                {active && current && (
                  <button
                    className="editFolder"
                    title="Edit folder"
                    aria-label="Edit folder"
                    onClick={() => manage(id)}
                  >
                    <Pencil />
                  </button>
                )}
              </div>
            )
          },
        )}
      </div>
      <div className="libraryFilters">
        <SearchBox value={q} set={set} placeholder="Search titles, authors and tags" />
        <label className={'dropdown' + (kind ? ' picked' : '')}>
          <select aria-label="Filter by source" value={kind} onChange={(e) => pick(e.target.value)}>
            <option value="">All sources</option>
            {kinds.map((t) => (
              <option key={t} value={t}>
                {t === 'Text' ? 'Text' : t + 's'}
              </option>
            ))}
          </select>
          <ChevronDown />
        </label>
        <label className={'dropdown' + (activeTag ? ' picked' : '')}>
          <select
            aria-label="Filter by tag"
            value={activeTag}
            onChange={(e) => chooseTag(e.target.value)}
          >
            <option value="">All tags</option>
            {available.map((t) => (
              <option key={t} value={keyFor(t)}>
                {t}
              </option>
            ))}
          </select>
          <ChevronDown />
        </label>
        <label className={'dropdown' + (status ? ' picked' : '')}>
          <select aria-label="Filter by reading status" value={status} onChange={e => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            <option value="unfinished">Unfinished</option>
            <option value="finished">Fully read</option>
          </select>
          <ChevronDown />
        </label>
        <button
          className={'outline' + (only ? ' picked' : '')}
          aria-pressed={only}
          onClick={() => bookmarked(!only)}
        >
          <Bookmark className="filterBookmark" fill="currentColor" />
          Bookmarked
        </button>
        <label className="dropdown sortLibrary">
          <ArrowDownWideNarrow />
          <select
            aria-label="Sort library"
            value={sort}
            onChange={(e) => write('prefs:libraryOrder', e.target.value)}
          >
            {ordering.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <ChevronDown />
        </label>
      </div>
      {filtered && (
        <div className="row resultSummary">
          <small>
            {visible.length} {visible.length === 1 ? 'result' : 'results'}
          </small>
          <button className="link" onClick={reset}>
            <X />
            Clear filters
          </button>
        </div>
      )}
      <div className="library">
        {visible.map((b) => (
          <BookCard
            key={b.id}
            b={b}
            p={p}
            known={known}
            del={() => confirm(b)}
            organise={() => organise(b)}
            openFolder={select}
            tag={activeTag}
            chooseTag={chooseTag}
          />
        ))}
      </div>
      {!visible.length && (
        <Empty
          title={filtered ? 'No matching texts' : 'No texts in this folder yet'}
          action={
            filtered ? (
              <button className="outline" onClick={reset}>
                Clear all filters
              </button>
            ) : (
              <div className="row emptyActions">
                <button className="outline" onClick={() => select('*')}>
                  View all texts
                </button>
                <button className="primary" onClick={p.add}>
                  Import text
                </button>
              </div>
            )
          }
        >
          {filtered
            ? 'Try another search or clear your filters.'
            : 'Import a text here or choose Organise on a text in your library to move it.'}
        </Empty>
      )}
      {(folderDialog === '' || folderToEdit) && (
        <FolderDialog p={p} existing={folderToEdit} close={() => manage(null)} select={select} />
      )}
      {edit && books.some((b) => b.id === edit.id) && (
        <OrganiseDialog book={edit} p={p} close={() => organise(null)} />
      )}
      {del && (
        <Dialog title="Remove text?" close={() => confirm(null)}>
          <p>
            “{del.title}” and its notes and bookmark will be deleted from your devices. Saved
            vocabulary stays in your list.
          </p>
          {err && <p className="error">{err}</p>}
          <div className="row end">
            <button className="outline" onClick={() => confirm(null)}>
              Cancel
            </button>
            <button className="primary danger" disabled={busy} onClick={remove}>
              Remove
            </button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
function BookCard({
  b,
  p,
  known,
  del,
  organise,
  openFolder,
  tag,
  chooseTag,
}: {
  b: Doc
  p: Shared
  known: Set<string>
  del: () => void
  organise: () => void
  openFolder: (id: string) => void
  tag: string
  chooseTag: (tag: string) => void
}) {
  const item = shelfFor(p.cloud.db, b.id)
  const folder = p.cloud.db[`folder:${item.folder}`]
  const { body, error, retry } = useText(b.id)
  const f = useMemo(() => counts(body), [body]),
    c = coverage(f, known, p.ignored),
    mark = p.cloud.db[`mark:${b.id}`],
    pos = p.cloud.db[`pos:${b.id}`]
  const progress = useMemo(
    () =>
      body && mark ? bookmarkPercent(splitPages(body, undefined, b.chapters), mark, f.total) : '',
    [body, mark, f.total, b.chapters],
  )
  const Icon = b.kind === 'Website' ? Globe2 : b.kind === 'PDF' ? FileText : Book
  return (
    <article className="bookpanel panel">
      <button {...bookPress(b,p.quickBook)} className="bookmain" onClick={() => p.open(b)}>
        {b.cover ? (
          <span className="photoCover">
            <img loading="lazy" src={coverSrc(b)} alt="" />
          </span>
        ) : b.id === 'cluj' ? (
          <img src="/cluj.webp" alt="" />
        ) : (
          <span className={'bookart ' + b.kind}>
            <Icon size={56} />
          </span>
        )}
        <div>
          <small>
            {b.kind}{' '}
            {b.chapters?.length
              ? ' · ' + b.chapters.length + (b.chapters.length === 1 ? ' chapter' : ' chapters')
              : ''}{' '}
            {body && ' · ' + c.total.toLocaleString('en-GB') + ' words'}
          </small>
          <h2 className={b.description || b.author ? 'withDescription' : ''}>{b.title}</h2>
          {b.author && <span className="bookAuthor">{b.author}</span>}
          {b.description && <span className="bookSummary">{b.description}</span>}
          <div className="row spread">
            <strong>
              {body ? <><Count value={c.percent} />% known</> : error ? 'Unavailable' : <Placeholder label="Counting…" />}
            </strong>
            <small>
              {body && c.n.toLocaleString('en-GB') + ' of ' + c.total.toLocaleString('en-GB')}
            </small>
          </div>
          <div className="progress">
            <i style={{ width: c.percent + '%' }} />
          </div>
        </div>
      </button>
      {(folder || item.tags.length > 0) && (
        <div className="tagRow cardTags">
          {folder && (
            <button className="tagPill folderPill" onClick={() => openFolder(item.folder)}>
              <Folder />
              <span>{folder}</span>
            </button>
          )}
          {item.tags.map((t) => (
            <button
              key={t}
              className={'tagPill' + (tag === keyFor(t) ? ' selected' : '')}
              aria-pressed={tag === keyFor(t)}
              onClick={() => chooseTag(tag === keyFor(t) ? '' : keyFor(t))}
            >
              <Tag />
              <span>{t}</span>
            </button>
          ))}
        </div>
      )}
      {mark && (
        <button className="bookmarkRow" title={mark.label} onClick={() => p.open(b, mark)}>
          <Bookmark fill="currentColor" />
          <span>Open bookmark · Page {mark.page + 1}</span>
          <b>{progress}</b>
        </button>
      )}
      <ReadingCompletion book={b} cloud={p.cloud} toast={p.toast} />
      <div className="row bookactions">
        <button className="link" onClick={() => (error ? retry() : p.open(b))}>
          <BookOpen />
          {error ? 'Retry' : p.cloud.db[`finished:${b.id}`] ? 'Open' : pos ? 'Continue' : 'Read'}
        </button>
        <button className="link organise" onClick={organise}>
          <Tags />
          Organise
        </button>
        <button className="icon quickTrigger" aria-label={'Quick actions for ' + b.title} onClick={()=>p.quickBook(b)}><MoreHorizontal/></button>
        {b.id !== 'cluj' && (
          <button className="icon" onClick={del} title="Remove text" aria-label="Remove text">
            <Trash2 />
          </button>
        )}
      </div>
    </article>
  )
}

export function QuickBook({p,book,app,close}:{p:Shared;book:Doc;app:PWA;close():void}){
  const [editing,edit]=useState(false)
  const [busy,wait]=useState(false)
  const [failure,fail]=useState(false)
  const mark=p.cloud.db[`mark:${book.id}`]
  const pos=p.cloud.db[`pos:${book.id}`]
  const saved=app.saved.includes(book.id)
  if(editing)return <OrganiseDialog p={p} book={book} close={close}/>
  return <Dialog title="Quick actions" close={close}>
    <div className="quickTitle"><BookOpen/><strong lang="ro">{book.title}</strong></div>
    <div className="quickMenu">
      <button onClick={()=>{close();p.open(book)}}><BookOpen/>{pos?'Continue reading':'Start reading'}</button>
      {mark && <button onClick={()=>{close();p.open(book,mark)}}><Bookmark/>Open bookmark · Page {mark.page+1}</button>}
      <button onClick={()=>edit(true)}><Pencil/>{book.id==='cluj'?'Organise in library':'Edit title, cover & details'}</button>
      <ReadingCompletion book={book} cloud={p.cloud} toast={p.toast}/>
      {app.available && !app.native && <button disabled={busy} onClick={async()=>{
        wait(true);fail(false)
        try{await app.change(book,{});p.toast('Saved on this device',true);close()}
        catch{fail(true)}finally{wait(false)}
      }}><ArrowDownToLine/>{busy?'Saving…':saved?'Update offline copy':'Save offline'}</button>}
    </div>
    {failure && <p role="alert">Couldn’t save this book. Check your connection and free space.</p>}
  </Dialog>
}

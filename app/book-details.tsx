'use client'
import { BusyMark } from './motion'
import { useRef, useState } from 'react'
import { ImagePlus } from 'lucide-react'
import type { Book } from './model'

export function coverSrc(book: Book) {
  return (
    '/api/books?id=' +
    encodeURIComponent(book.id) +
    '&cover=' +
    encodeURIComponent(book.cover || '')
  )
}
// Only the resized, re-encoded preview is uploaded. Do not retain camera metadata.
async function prepareCover(file: File, embedded = false) {
  if (file.size > 30000000) throw Error('Choose a cover photo under 30 MB.')
  if (!file.type.startsWith('image/') || (!embedded && file.type === 'image/svg+xml'))
    throw Error('Choose a photo such as a JPEG, PNG or WebP.')
  const src = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = src
    await img.decode()
    const ratio = Math.min(1, 1000 / Math.max(img.naturalWidth, img.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio))
    canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio))
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    for (const quality of [0.88, 0.76, 0.58, 0.4]) {
      const data = canvas.toDataURL('image/jpeg', quality)
      if (data.startsWith('data:image/jpeg;base64,') && data.length <= 800000) return data
    }
    throw Error()
  } catch {
    throw Error('Unable to read this photo. Try a JPEG or PNG.')
  } finally {
    URL.revokeObjectURL(src)
  }
}
export function useBookDetails(book?: Book) {
  const [title, name] = useState(book?.title || '')
  const [author, setAuthor] = useState(book?.author || '')
  const [description, describe] = useState(book?.description || '')
  const [photo, change] = useState<string | null | undefined>()
  const [preparing, wait] = useState(false)
  const [error, fail] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const preview = photo === undefined && book?.cover ? coverSrc(book) : photo
  function reset() {
    name('')
    setAuthor('')
    describe('')
    change(undefined)
    fail('')
  }
  async function pick(file: File, embedded = false) {
    wait(true)
    fail('')
    try {
      change(await prepareCover(file, embedded))
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  const fields = (
    <div className="bookFields">
      <label className="field">
        Title
        <input
          maxLength={200}
          value={title}
          placeholder="Give this text a title"
          onChange={(e) => name(e.target.value)}
        />
      </label>
      <label className="field">
        Author
        <input
          maxLength={500}
          value={author}
          placeholder="Author (optional)"
          onChange={(e) => setAuthor(e.target.value)}
        />
      </label>
      <div className="coverField">
        <div className="miniCover">
          {preview ? <img src={preview} alt="Cover preview" /> : <ImagePlus />}
        </div>
        <div>
          <strong>Cover photo</strong>
          <input
            type="file"
            aria-label="Cover photo"
            ref={input}
            hidden
            accept="image/*"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) void pick(file)
              e.currentTarget.value = ''
            }}
          />
          <div className="row">
            <button
              type="button"
              className="outline"
              disabled={preparing}
              onClick={() => input.current?.click()}
            >
              {preparing ? (
                <>
                  <BusyMark />
                  Preparing…
                </>
              ) : preview ? (
                'Change photo'
              ) : (
                'Choose photo'
              )}
            </button>
            {preview && (
              <button
                type="button"
                className="link"
                disabled={preparing}
                onClick={() => {
                  change(null)
                  fail('')
                }}
              >
                Remove
              </button>
            )}
          </div>
          {error && (
            <small role="alert" className="error">
              {error}
            </small>
          )}
        </div>
      </div>
      <label className="field">
        Description
        <textarea
          rows={3}
          maxLength={3000}
          placeholder="What’s this book about? (optional)"
          value={description}
          onChange={(e) => describe(e.target.value)}
        />
      </label>
    </div>
  )
  return {
    title,
    name,
    reset,
    async loadEpub(data: { title: string; author: string; description: string; cover?: File }) {
      reset()
      name(data.title)
      setAuthor(data.author)
      describe(data.description)
      if (data.cover) await pick(data.cover, true)
    },
    preparing,
    fields,
    changed:
      !!book &&
      (title.trim() !== book.title ||
        author.trim() !== (book.author || '') ||
        description.trim() !== (book.description || '') ||
        photo !== undefined),
    data: { title: title.trim(), author: author.trim(), description: description.trim(), photo },
  }
}

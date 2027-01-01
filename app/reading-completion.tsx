'use client'
import { CircleCheck, Circle } from 'lucide-react'
import type { Shared } from './noxi'
import type { Book } from './model'

// Completion is an explicit choice, independent of the last word read,
// the bookmark, vocabulary coverage and time spent studying.
export function ReadingCompletion({ book, cloud, toast }: Pick<Shared, 'cloud' | 'toast'> & { book: Book }) {
  const key = `finished:${book.id}` as const
  const finished = cloud.db[key] === true
  return (
    <button
      type="button"
      className="readingCompletion"
      aria-label={'Mark as fully read · ' + book.title}
      aria-pressed={finished}
      onClick={() => {
        cloud.write(key, finished ? null : true)
        toast(finished ? 'Marked as unfinished' : 'Marked as fully read', !finished)
      }}
    >
      {finished ? <CircleCheck size={19} /> : <Circle size={19} />}
      {finished ? <>Fully read <span>Undo</span></> : 'Mark as fully read'}
    </button>
  )
}

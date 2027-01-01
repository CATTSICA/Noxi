'use client'
import { useState } from 'react'
import { Copy, Share } from 'lucide-react'
import { importHash } from './shortcut'

export function ShortcutHelp() {
  const [copied, confirm] = useState(false)
  const link = typeof window === 'undefined' ? '' : window.location.origin + '/' + importHash
  return (
    <details className="shortcutHelp">
      <summary>
        <Share size={17} /> Import from Safari with Shortcuts
      </summary>
      <p>
        Set this up once on your iPhone or iPad. Sign in to Noxi in Safari with the same account as your
        Home Screen app.
      </p>
      <button
        className="outline"
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(link)
            confirm(true)
          } catch {
            window.prompt('Copy the Noxi link prefix', link)
          }
        }}
      >
        <Copy size={16} />
        {copied ? 'Copied link prefix' : 'Copy Noxi link prefix'}
      </button>
      <ol>
        <li>
          In Apple Shortcuts, create a shortcut named <b>Read in Noxi</b>. Open Details, enable{' '}
          <b>Show in Share Sheet</b> and set the input type to <b>URLs</b>.
        </li>
        <li>
          Add <b>URL Encode</b> with <b>Shortcut Input</b> as its input.
        </li>
        <li>
          Add <b>Text</b>. Paste the copied prefix, then insert the result of URL Encode immediately
          after the equals sign, with no spaces or line breaks.
        </li>
        <li>
          Add <b>Open URLs</b> using the Text result. Tap Done.
        </li>
      </ol>
      <p>
        In Safari, share a public article to <b>Read in Noxi</b>. Check the link, tap <b>Get article</b>,
        then <b>Save and read</b>.
      </p>
    </details>
  )
}

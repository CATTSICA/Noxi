import type { Metadata } from 'next'
import '@fontsource-variable/dm-sans'
import '@fontsource-variable/lora'
import './globals.css'
import './library.css'
import './dark.css'
import './study.css'
import './books.css'
import './translation-test.css'
export const metadata: Metadata = {
  title: 'Lumi · Romanian Reader',
  description: 'Read in Romanian, learn new words and review them in your own library.',
  icons: { icon: '/favicon.svg', apple: '/apple.png' },
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Lumi', statusBarStyle: 'default' },
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{if(localStorage.getItem('lumi-theme')==='dark')document.documentElement.dataset.theme='dark'}catch{}",
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  )
}

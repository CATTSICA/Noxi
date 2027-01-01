import type { Metadata, Viewport } from 'next'
import '@fontsource-variable/dm-sans'
import '@fontsource-variable/lora'
import './globals.css'
import './library.css'
import './dark.css'
import './study.css'
import './books.css'
import './translation-test.css'
import './accessibility.css'
import './home.css'
import './monitoring.css'
import './motion.css'
import './mobile.css'
import './pwa.css'
import './reminders.css'
import './dictionary.css'
import './experience.css'
export const viewport: Viewport = {
  width: 'device-width', initialScale: 1, viewportFit: 'cover',
  themeColor: '#7050c8',
}
export const metadata: Metadata = {
  title: 'Noxi · Romanian Reader',
  description: 'Read in Romanian, learn new words and review them in your own library.',
  icons: { icon: '/favicon.svg?noxi', apple: '/apple.png?noxi' },
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Noxi', statusBarStyle: 'default' },
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "if(matchMedia('(display-mode: standalone)').matches||navigator.standalone)document.documentElement.dataset.installed='true';try{if(localStorage.getItem('lumi-theme')==='dark')document.documentElement.dataset.theme='dark'}catch{}",
          }}
        />
        <script defer src="/reader-touch.js?v=4" />
      </head>
      <body>{children}</body>
    </html>
  )
}

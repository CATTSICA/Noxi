import type { Metadata } from 'next'
import '@fontsource-variable/dm-sans'
import '@fontsource-variable/lora'
import './globals.css'
export const metadata: Metadata = {
  title: 'Lumi · Romanian Reader',
  description: 'Read in Romanian, learn new words and review them in your own library.',
  icons: { icon: '/favicon.svg', apple: '/apple.png' },
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Lumi', statusBarStyle: 'default' },
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}

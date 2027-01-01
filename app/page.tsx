import { SignedOut } from './pwa'
import { getChatGPTUser, chatGPTSignInPath } from './chatgpt-auth'
import ReaderApp from './noxi'
export const dynamic = 'force-dynamic'
export default async function Page() {
  const user = await getChatGPTUser()
  if (!user && process.env.NODE_ENV !== 'development')
    return (
      <main>
        <SignedOut />
        <a href={chatGPTSignInPath('/')} target="_top">
          Sign in to Noxi
        </a>
      </main>
    )
  const owner = user?.userId || 'preview'
  return <ReaderApp key={owner} owner={owner} />
}

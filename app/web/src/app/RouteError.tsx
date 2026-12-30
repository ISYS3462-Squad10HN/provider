import { type ComponentProps, useEffect, useState } from 'react'
import { useLocation, useRouteError } from 'react-router'
import { Button, ClosedSignPicture, MessagePage, PageMessage } from '@/shared/ui'
import { alreadyReloaded, PageNotLoaded, reloadIfOnline } from './latePage'

interface RouteErrorProps {
  /** Shown inside the signed-in layout, which stays usable. */
  inShell?: boolean
}

/** What the router shows when a page can't be loaded or crashes. */
export function RouteError({ inShell = false }: RouteErrorProps) {
  const notLoaded = useRouteError() instanceof PageNotLoaded
  const { key } = useLocation()
  // The key gives every address its own try.
  return <PageProblem key={key} notLoaded={notLoaded} inShell={inShell} />
}

function PageProblem({ notLoaded, inShell }: { notLoaded: boolean; inShell: boolean }) {
  // Usually a new release while the app was open: one reload gets it, at the same address.
  const [reloading, setReloading] = useState<'by itself' | 'asked' | null>(() =>
    notLoaded && !alreadyReloaded() ? 'by itself' : null,
  )

  useEffect(() => {
    if (!reloading) return
    const leaving = new AbortController()
    void reloadIfOnline(reloading === 'by itself', leaving.signal).then((started) => {
      if (!started && !leaving.signal.aborted) setReloading(null)
    })
    return () => leaving.abort()
  }, [reloading])

  if (reloading === 'by itself') {
    return (
      <div className="page-loading" role="status">
        Loading…
      </div>
    )
  }

  const Message = inShell ? PageMessage : MessagePage
  const shared: Pick<ComponentProps<typeof PageMessage>, 'picture' | 'action'> = {
    picture: <ClosedSignPicture size={64} />,
    action: (
      <Button variant="primary" busy={reloading === 'asked'} onClick={() => setReloading('asked')}>
        Try again
      </Button>
    ),
  }
  return notLoaded ? (
    <Message {...shared} title="Back in a moment">
      This page can’t be loaded right now. Check your connection and try again.
    </Message>
  ) : (
    <Message {...shared} title="Something went wrong">
      This page stopped working. Everything you saved is safe.
    </Message>
  )
}

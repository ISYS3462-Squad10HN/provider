import { useEffect, useRef, useState } from 'react'
import { Navigate, useSearchParams } from 'react-router'
import { useLoadError } from '@/shared/http/loadError'
import { useFinishSignIn } from '../hooks/useFinishSignIn'
import { useSsoExchange } from '../hooks/useGoogleSignIn'
import { takeReturn } from '../returnTo'
import { GoogleProblem } from './GoogleProblem'

// Google sends the browser here with a one-time ticket. A known provider is signed in; a new one finishes
// sign-up on F-05 with the fields Google didn't give.
export function GoogleCallback() {
  const ticket = useSearchParams()[0].get('ticket') ?? ''
  const exchange = useSsoExchange(ticket)
  const finish = useFinishSignIn()
  const started = useRef(false)
  // Where to go once signed in: the page the person was sent to sign in from (kept for the Google trip).
  const [returnTo, setReturnTo] = useState<string | null>(null)
  const [failure, setFailure] = useState<unknown>(null)
  const [retrying, setRetrying] = useState(false)
  const exchangeError = useLoadError(exchange)

  const data = exchange.data
  useEffect(() => {
    if (data?.status !== 'AUTHENTICATED' || started.current) return
    started.current = true
    finish(data.tokens).then(
      () => setReturnTo(takeReturn()),
      (error: unknown) => {
        setFailure(error)
        setRetrying(false)
      },
    )
  }, [data, finish])

  if (!ticket) return <GoogleProblem error={null} />
  if (returnTo) return <Navigate to={returnTo} replace />
  if (exchangeError || failure) {
    return (
      <GoogleProblem
        error={exchangeError ?? failure}
        busy={exchange.isFetching || retrying}
        onRetry={() => {
          // Signed in but "who am I" failed: ask that again (the ticket is used up). Otherwise swap it again.
          if (failure) {
            started.current = false
            setRetrying(true)
          } else void exchange.refetch()
        }}
      />
    )
  }
  if (data?.status === 'REGISTRATION_REQUIRED') {
    return <Navigate to={`/register/complete?ticket=${encodeURIComponent(ticket)}`} replace />
  }
  return (
    <div className="page-loading" role="status">
      Signing you in…
    </div>
  )
}

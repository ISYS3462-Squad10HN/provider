import { Navigate, Outlet, useLocation } from 'react-router'
import { useRestoreSession } from '@/modules/auth'
import { useSessionStore } from '@/shared/stores/sessionStore'

// Blocks every page inside the shell until the receptionist is signed in.
export function RequireAuth() {
  const { signedIn, checking } = useRestoreSession()
  const location = useLocation()
  const expired = useSessionStore((s) => s.expired)

  if (checking) {
    return (
      <div className="page-loading" role="status">
        Checking your session…
      </div>
    )
  }
  if (!signedIn) {
    // The whole address, not just the path: Stripe's return page needs its ?session_id after signing in again.
    const from = `${location.pathname}${location.search}${location.hash}`
    // `expired`: the session ran out while working, so sign-in first says why (S-03).
    return <Navigate to="/sign-in" replace state={{ from, expired }} />
  }
  return <Outlet />
}

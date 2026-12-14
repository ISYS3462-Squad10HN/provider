import { Navigate, Outlet, useLocation } from 'react-router'
import { useRestoreSession } from '@/modules/auth'

// Blocks every page inside the shell until the receptionist is signed in.
export function RequireAuth() {
  const { signedIn, checking } = useRestoreSession()
  const location = useLocation()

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
    return <Navigate to="/sign-in" replace state={{ from }} />
  }
  return <Outlet />
}

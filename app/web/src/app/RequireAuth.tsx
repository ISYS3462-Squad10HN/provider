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
    return <Navigate to="/sign-in" replace state={{ from: location.pathname }} />
  }
  return <Outlet />
}

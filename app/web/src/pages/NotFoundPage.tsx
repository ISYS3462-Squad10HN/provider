import { Link } from 'react-router'

export function NotFoundPage() {
  return (
    <div className="auth-page">
      <div className="auth-form">
        <h1>Page not found</h1>
        <p className="muted">The address may be wrong or the page has moved.</p>
        <Link to="/bookings">Go to bookings</Link>
      </div>
    </div>
  )
}

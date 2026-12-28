import { Link } from 'react-router'
import { Alert } from '@/shared/ui'

export function RegisterForm() {
  return (
    <div className="auth-form">
      <h1>Create an account</h1>
      <Alert>Registration is being built in the next sprint.</Alert>
      <p className="muted">
        Already registered? <Link to="/sign-in">Sign in</Link>
      </p>
    </div>
  )
}

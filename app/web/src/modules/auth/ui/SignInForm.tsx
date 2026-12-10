import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { Alert, BrandLockup, Button, TextField, buttonClassName } from '@/shared/ui'
import { signInErrorMessage, useSignIn } from '../hooks/useSignIn'
import { authService } from '../services/authService'

export function SignInForm() {
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const signIn = useSignIn()
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from ?? '/bookings'

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    signIn.mutate(
      { identifier: identifier.trim(), password },
      { onSuccess: () => navigate(from, { replace: true }) },
    )
  }

  return (
    <form className="auth-form" onSubmit={onSubmit} noValidate>
      <BrandLockup size="large" />
      <h1>Sign in</h1>
      <p className="muted">For hotels, resorts and homestays in Japan and South Korea.</p>

      {signIn.isError ? <Alert tone="error">{signInErrorMessage(signIn.error)}</Alert> : null}

      <TextField
        label="Email or phone number"
        name="identifier"
        autoComplete="username"
        value={identifier}
        onChange={(e) => setIdentifier(e.target.value)}
        required
      />
      <TextField
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        required
      />

      <Button type="submit" busy={signIn.isPending} disabled={!identifier || !password}>
        Sign in
      </Button>

      <div className="divider" role="separator">
        or
      </div>

      <a className={buttonClassName('secondary')} href={authService.googleSignInUrl()}>
        Continue with Google
      </a>

      <p className="muted">
        New provider? <Link to="/register">Create an account</Link>
      </p>
    </form>
  )
}

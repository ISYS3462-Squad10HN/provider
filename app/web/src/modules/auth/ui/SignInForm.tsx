import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { isUnavailable } from '@/shared/http/httpClient'
import {
  Alert,
  BrandLockup,
  Button,
  SelectField,
  TextField,
  buttonClassName,
  usePageTitle,
} from '@/shared/ui'
import { signInErrorMessage, useSignIn } from '../hooks/useSignIn'
import { returnFromState, rememberReturn } from '../returnTo'
import { authService } from '../services/authService'
import { callingCodes, signInIdentifier, toE164 } from './rules'
import styles from './SignInForm.module.css'

function GoogleMark() {
  return (
    <svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z"
      />
      <path
        fill="#34A853"
        d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.83.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z"
      />
      <path
        fill="#FBBC05"
        d="M3.97 10.72a5.4 5.4 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1l3.01-2.33z"
      />
      <path
        fill="#EA4335"
        d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z"
      />
    </svg>
  )
}

type Errors = Partial<Record<'identifier' | 'dialCountry' | 'password', string>>

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE = /^\+[1-9]\d{6,14}$/

function check(identifier: string, password: string): Errors {
  const errors: Errors = {}
  const id = identifier.trim()
  if (!id) errors.identifier = 'Enter your email or phone number.'
  else if (!EMAIL.test(id) && !PHONE.test(id))
    errors.identifier =
      'Enter an email, or a phone number with country code, e.g. +81 90 1234 5678.'
  if (!password) errors.password = 'Enter your password.'
  return errors
}

export function SignInForm() {
  usePageTitle('Sign in')
  const [identifier, setIdentifier] = useState('')
  const [dialCountry, setDialCountry] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [errors, setErrors] = useState<Errors>({})
  const [attempts, setAttempts] = useState(0)
  const formRef = useRef<HTMLFormElement>(null)
  const signIn = useSignIn()
  const navigate = useNavigate()
  const location = useLocation()
  const from = returnFromState(location.state)
  const trimmed = identifier.trim()
  const localPhone = /^[0-9][0-9\s-]*$/.test(trimmed)
  const dialCode = callingCodes.find((country) => country.country === dialCountry)?.code ?? ''

  // After a try with missing or wrong input, put the cursor on the first field to fix.
  useEffect(() => {
    if (attempts) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [attempts])

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    const normalized = trimmed.startsWith('+')
      ? signInIdentifier(trimmed)
      : localPhone && dialCode
        ? toE164(dialCode, trimmed)
        : trimmed
    const found = check(normalized, password)
    if (localPhone && !dialCode) {
      delete found.identifier
      found.dialCountry = 'Choose a country calling code.'
    }
    setErrors(found)
    if (Object.keys(found).length) {
      setAttempts((n) => n + 1)
      return
    }
    signIn.mutate(
      { identifier: normalized, password },
      { onSuccess: () => navigate(from, { replace: true }) },
    )
  }

  return (
    <div className={styles.page}>
      <form ref={formRef} className={styles.card} onSubmit={onSubmit} noValidate>
        <BrandLockup size="large" />

        <div className={styles.intro}>
          <h1>Sign in</h1>
          <p>Manage bookings for your properties.</p>
        </div>

        {signIn.isError ? <Alert tone="error">{signInErrorMessage(signIn.error)}</Alert> : null}

        <TextField
          label="Email or phone number"
          name="identifier"
          autoComplete="username"
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          error={errors.identifier}
          required
        />
        {localPhone ? (
          <SelectField
            label="Country calling code"
            value={dialCountry}
            error={errors.dialCountry}
            onChange={(e) => setDialCountry(e.target.value)}
          >
            <option value="">Choose your country</option>
            {callingCodes.map((country) => (
              <option key={country.country} value={country.country}>
                {country.label}
              </option>
            ))}
          </SelectField>
        ) : null}
        <TextField
          label="Password"
          name="password"
          type={showPassword ? 'text' : 'password'}
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
          required
          below={
            <label className={styles.showPassword}>
              <input
                type="checkbox"
                checked={showPassword}
                onChange={(e) => setShowPassword(e.target.checked)}
              />
              Show password
            </label>
          }
        />

        {/* S-02: what was typed stays, so trying again is one press. */}
        <Button type="submit" variant="accent" busy={signIn.isPending}>
          {signIn.isError && isUnavailable(signIn.error) ? 'Try again' : 'Sign in'}
        </Button>

        <div className={styles.divider} role="separator">
          or
        </div>

        {/* Google takes the browser out of the app; the page to come back to is kept for the trip. */}
        <a
          className={buttonClassName('secondary')}
          href={authService.googleSignInUrl()}
          onClick={() => rememberReturn(from)}
        >
          <GoogleMark />
          Continue with Google
        </a>

        <p className={styles.foot}>
          New provider? <Link to="/register">Create an account</Link>
        </p>
      </form>
    </div>
  )
}

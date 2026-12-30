import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { HttpError, isUnavailable } from '@/shared/http/httpClient'
import { useLoadError } from '@/shared/http/loadError'
import {
  Alert,
  BrandLockup,
  Button,
  SelectField,
  TextField,
  usePageTitle,
  ValueBox,
} from '@/shared/ui'
import { useCompleteSignUp, useCountries, useSsoExchange } from '../hooks/useGoogleSignIn'
import type { SsoField } from '../services/authService'
import { takeReturn } from '../returnTo'
import { GoogleProblem } from './GoogleProblem'
import {
  ADDRESS_MAX,
  check,
  COMPANY_MAX,
  type Errors,
  type Field,
  type Values,
} from './completeSignUpRules'
import { callingCodes, EMAIL_MAX, toE164 } from './rules'
import signIn from './SignInForm.module.css'
import styles from './CompleteSignUpForm.module.css'

// The service's field names → this form's fields and wording (ProblemDetail `errors[].field`).
const SERVER_FIELDS: Record<string, [Field, string]> = {
  email: ['email', 'Enter a valid email address.'],
  phone: ['phoneNumber', 'Check the phone number and its calling code.'],
  countryCode: ['countryCode', 'Choose your country of residence.'],
  companyName: ['companyName', 'Check the company name.'],
  address: ['address', 'Check the address.'],
}

function serverFieldErrors(error: unknown): Errors {
  if (!(error instanceof HttpError) || error.status !== 400) return {}
  const list = (error.body as { errors?: { field?: string }[] } | null)?.errors ?? []
  const errors: Errors = {}
  for (const { field } of list) {
    const known = field ? SERVER_FIELDS[field] : undefined
    if (known) errors[known[0]] = known[1]
  }
  return errors
}

function problemMessage(error: unknown): string | null {
  if (error instanceof HttpError) {
    if (error.status === 400) return null // shown on the fields
    if (error.status === 409)
      return 'Another account already uses this phone number or email. Check the number, or sign in to that account instead.'
    if (isUnavailable(error))
      return 'Sign-up is temporarily unavailable. What you typed is kept; try again in a minute.'
  }
  return 'Couldn’t finish sign-up. Check your connection and try again.'
}

// F-05: a first Google sign-in asks only for what Google didn't give (PP-REG-U01, U02).
export function CompleteSignUpForm() {
  const ticket = useSearchParams()[0].get('ticket') ?? ''
  const exchange = useSsoExchange(ticket)
  const error = useLoadError(exchange)

  if (!ticket) return <GoogleProblem error={null} />
  if (error)
    return (
      <GoogleProblem
        error={error}
        busy={exchange.isFetching}
        onRetry={() => void exchange.refetch()}
      />
    )
  if (!exchange.data) {
    return (
      <div className="page-loading" role="status">
        Loading your Google account…
      </div>
    )
  }
  // A sign-in ticket here was used up by its first read, so it can't finish a sign-up.
  if (exchange.data.status !== 'REGISTRATION_REQUIRED') return <GoogleProblem error={null} />
  return (
    <Form ticket={ticket} googleEmail={exchange.data.email} missing={exchange.data.missingFields} />
  )
}

function Form({
  ticket,
  googleEmail,
  missing,
}: {
  ticket: string
  googleEmail: string | null
  missing: SsoField[]
}) {
  usePageTitle('Finish setting up your account')
  const askEmail = missing.includes('email') || !googleEmail
  const [values, setValues] = useState<Values>({
    email: googleEmail ?? '',
    companyName: '',
    countryCode: '',
    address: '',
    dialCode: '',
    phoneNumber: '',
  })
  // The calling code follows the country of residence until it is picked by hand.
  const [dialCountry, setDialCountry] = useState('')
  const [errors, setErrors] = useState<Errors>({})
  const [attempts, setAttempts] = useState(0)
  const formRef = useRef<HTMLFormElement>(null)
  const countries = useCountries()
  const complete = useCompleteSignUp()
  const [retrying, setRetrying] = useState(false)
  const navigate = useNavigate()

  const shownDialCountry = dialCountry || values.countryCode
  const dialCode = callingCodes.find((c) => c.country === shownDialCountry)?.code ?? ''

  useEffect(() => {
    if (attempts) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [attempts])

  const set = (field: keyof Values) => (value: string) => {
    setValues((v) => ({ ...v, [field]: value }))
    setErrors((e) => {
      const next = { ...e }
      delete next[field as Field]
      return next
    })
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    const all = { ...values, dialCode }
    const found = check(all, askEmail)
    setErrors(found)
    if (Object.keys(found).length) {
      setAttempts((n) => n + 1)
      return
    }
    complete.mutate(
      {
        ticket,
        ...(askEmail ? { email: values.email.trim() } : {}),
        phone: toE164(dialCode, values.phoneNumber),
        countryCode: values.countryCode,
        companyName: values.companyName.trim(),
        address: values.address.trim(),
      },
      {
        onSuccess: () => navigate(takeReturn(), { replace: true }),
        onError: (error) => {
          const fromServer = serverFieldErrors(error)
          if (Object.keys(fromServer).length) {
            setErrors(fromServer)
            setAttempts((n) => n + 1)
          }
        },
      },
    )
  }

  // The account was created, but signing in after it failed: only that is retried, the form is done.
  if (complete.accountCreated && (complete.isError || retrying)) {
    return (
      <div className={signIn.page}>
        <div className={signIn.card}>
          <BrandLockup size="large" />
          <div className={signIn.intro}>
            <h1>Your account is ready</h1>
            <p role="status">
              {retrying ? 'Signing you in…' : 'We couldn’t sign you in yet. Try again in a minute.'}
            </p>
          </div>
          <Button
            variant="accent"
            busy={complete.isPending}
            onClick={() => {
              setRetrying(true)
              complete.mutate(complete.variables!, {
                onSuccess: () => navigate(takeReturn(), { replace: true }),
                onSettled: () => setRetrying(false),
              })
            }}
          >
            Try again
          </Button>
        </div>
      </div>
    )
  }

  // The ticket ran out or was used while the form was open: start the Google step again.
  if (complete.error instanceof HttpError && complete.error.status === 401) {
    return <GoogleProblem error={complete.error} onRetry={() => undefined} />
  }
  const problem = complete.isError ? problemMessage(complete.error) : null

  return (
    <div className={signIn.page}>
      <form ref={formRef} className={signIn.card} onSubmit={onSubmit} noValidate>
        <BrandLockup size="large" />

        <div className={signIn.intro}>
          <h1>Finish setting up your account</h1>
          <p>You signed in with Google. We need a few details Google doesn’t share.</p>
        </div>

        {askEmail ? (
          <TextField
            label="Email"
            type="email"
            inputMode="email"
            autoComplete="email"
            maxLength={EMAIL_MAX}
            value={values.email}
            hint={
              googleEmail
                ? 'Google supplied this address. Check it before continuing.'
                : 'Google didn’t share an address. Enter the email where you receive booking updates.'
            }
            onChange={(e) => set('email')(e.target.value)}
            error={errors.email}
            required
          />
        ) : (
          <ValueBox
            label="Google account"
            hint="This email came from your Google account and is used to sign in."
          >
            {googleEmail}
          </ValueBox>
        )}

        <TextField
          label="Company name"
          autoComplete="organization"
          counter={COMPANY_MAX}
          value={values.companyName}
          onChange={(e) => set('companyName')(e.target.value)}
          error={errors.companyName}
          required
        />

        <SelectField
          label="Country of residence"
          value={values.countryCode}
          disabled={!countries.data}
          hint={
            countries.isError
              ? 'Couldn’t load the list of countries. Reload the page to try again.'
              : 'Where your business is based.'
          }
          onChange={(e) => set('countryCode')(e.target.value)}
          error={errors.countryCode}
          required
        >
          <option value="">{countries.data ? 'Choose a country' : 'Loading countries…'}</option>
          {(countries.data ?? []).map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </SelectField>

        <TextField
          label="Address"
          autoComplete="street-address"
          counter={ADDRESS_MAX}
          placeholder="e.g. 2-14-7 Namba, Chuo-ku, Osaka 542-0076"
          value={values.address}
          onChange={(e) => set('address')(e.target.value)}
          error={errors.address}
          required
        />

        <fieldset className={styles.phone}>
          <legend className={styles.label}>
            Phone
            <span aria-hidden="true" className={styles.star}>
              {' '}
              *
            </span>
          </legend>
          <SelectField
            label="Calling code"
            value={shownDialCountry}
            onChange={(e) => setDialCountry(e.target.value)}
          >
            <option value="">Code</option>
            {callingCodes.map((c) => (
              <option key={c.country} value={c.country}>
                {c.label}
              </option>
            ))}
          </SelectField>
          <TextField
            label="Number"
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            placeholder="e.g. 90 1234 5678"
            value={values.phoneNumber}
            onChange={(e) => set('phoneNumber')(e.target.value)}
            error={errors.phoneNumber}
            required
          />
        </fieldset>

        {problem ? <Alert tone="error">{problem}</Alert> : null}
        <Button type="submit" variant="accent" busy={complete.isPending}>
          Save and continue
        </Button>

        <p className={signIn.foot}>No password needed: you’ll always sign in with Google.</p>
      </form>
    </div>
  )
}

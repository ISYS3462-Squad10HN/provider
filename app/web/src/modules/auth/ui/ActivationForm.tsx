import { useMutation } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { HttpError } from '@/shared/http/httpClient'
import { Alert, Button, TextField } from '@/shared/ui'
import { registrationService } from '../services/registrationService'
import { RegistrationCard } from './RegistrationCard'
import { validateEmail } from './rules'
import styles from './RegisterForm.module.css'

export function ActivationForm() {
  const [params] = useSearchParams()
  const token = params.get('token')?.trim()
  const activate = useMutation({ mutationFn: registrationService.activate })
  const status = activate.error instanceof HttpError ? activate.error.status : undefined
  const invalid = !token || status === 400 || status === 404
  const rejected = status === 401
  const expired = status === 410

  if (activate.isSuccess) {
    return (
      <RegistrationCard title="Account activated">
        <Alert tone="success">Your account is ready to use.</Alert>
        <Link to="/sign-in">Continue to sign in</Link>
      </RegistrationCard>
    )
  }

  return (
    <RegistrationCard title="Activate your account">
      {invalid || expired || rejected ? (
        <>
          <Alert tone="error">
            {rejected
              ? 'This activation link is invalid or has expired.'
              : expired
                ? 'This activation link has expired.'
                : 'This activation link is invalid.'}
          </Alert>
          <Link to="/register">Back to registration</Link>
          <ResendActivation />
        </>
      ) : (
        <>
          {activate.isError ? (
            <Alert tone="error">Activation couldn’t be completed. Try again.</Alert>
          ) : null}
          <Button
            variant="accent"
            busy={activate.isPending}
            onClick={() => {
              if (token) activate.mutate(token)
            }}
          >
            {activate.isError ? 'Try again' : 'Activate account'}
          </Button>
        </>
      )}
      <Link to="/sign-in">Back to sign in</Link>
    </RegistrationCard>
  )
}

function ResendActivation() {
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string>()
  const send = useMutation({ mutationFn: registrationService.resend })

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const invalid = validateEmail(email)
    setError(invalid)
    if (!invalid && !send.isPending) send.mutate(email.trim())
  }

  if (send.isSuccess) {
    return (
      <Alert tone="success">If the account is still pending, a new link has been requested.</Alert>
    )
  }

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <TextField
        label="Email address"
        type="email"
        autoComplete="email"
        value={email}
        disabled={send.isPending}
        error={error}
        onChange={(event) => {
          setEmail(event.target.value)
          setError(undefined)
        }}
      />
      {send.isError ? <Alert tone="error">Couldn’t request a new link. Try again.</Alert> : null}
      <Button type="submit" variant="secondary" busy={send.isPending}>
        Request a new activation link
      </Button>
    </form>
  )
}

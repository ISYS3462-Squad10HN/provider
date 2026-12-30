import { useMutation } from '@tanstack/react-query'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { HttpError, isUnavailable } from '@/shared/http/httpClient'
import { Alert, Button, TextField } from '@/shared/ui'
import { registrationService } from '../services/registrationService'
import { validateEmail } from './rules'
import styles from './RegisterForm.module.css'

function resendErrorMessage(error: unknown): string {
  if (error instanceof HttpError && error.status === 429)
    return 'Too many requests. Wait a moment and try again.'
  if (isUnavailable(error))
    return 'Sending activation links is temporarily unavailable. Try again in a minute.'
  return 'Couldn’t request a new link. Try again.'
}

export function ResendActivation({ initialEmail }: { initialEmail?: string }) {
  const [email, setEmail] = useState(initialEmail ?? '')
  const [editing, setEditing] = useState(initialEmail === undefined)
  const [error, setError] = useState<string>()
  const nextEmail = useRef<HTMLButtonElement>(null)
  const send = useMutation({ mutationFn: registrationService.resend })

  useEffect(() => {
    if (send.isSuccess) nextEmail.current?.focus()
  }, [send.isSuccess])

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const invalid = validateEmail(email)
    setError(invalid)
    if (!invalid && !send.isPending) send.mutate(email.trim())
  }

  if (send.isSuccess) {
    return (
      <div className={styles.form}>
        <Alert tone="success">
          If an account is still pending for {send.variables}, a new link has been requested.
        </Alert>
        <Button
          ref={nextEmail}
          variant="secondary"
          onClick={() => {
            setEmail('')
            setEditing(true)
            send.reset()
          }}
        >
          Use another email
        </Button>
      </div>
    )
  }

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      {editing ? (
        <TextField
          label="Email address"
          type="email"
          autoComplete="email"
          autoFocus
          required
          value={email}
          disabled={send.isPending}
          error={error}
          onChange={(event) => {
            setEmail(event.target.value)
            setError(undefined)
            if (send.isError) send.reset()
          }}
        />
      ) : null}
      {send.isError ? <Alert tone="error">{resendErrorMessage(send.error)}</Alert> : null}
      <Button type="submit" variant="secondary" busy={send.isPending}>
        {editing ? 'Request a new activation link' : 'Didn’t get it? Send a new link'}
      </Button>
    </form>
  )
}

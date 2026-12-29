import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { HttpError, isUnavailable } from '@/shared/http/httpClient'
import {
  Alert,
  BrokenLinkPicture,
  Button,
  MailDonePicture,
  MessagePage,
  buttonClassName,
} from '@/shared/ui'
import { registrationService } from '../services/registrationService'
import { RegistrationCard } from './RegistrationCard'
import { ResendActivation } from './ResendActivation'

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
      <MessagePage
        picture={<MailDonePicture size={64} />}
        title="Your account is ready"
        focusTitle
        action={
          <Link className={buttonClassName('accent')} to="/sign-in">
            Sign in
          </Link>
        }
      >
        You can now sign in to the Provider Portal.
      </MessagePage>
    )
  }

  if (invalid || expired || rejected) {
    const message = rejected
      ? 'This link may have expired or already been used. If you already activated your account, sign in.'
      : expired
        ? 'This activation link has expired.'
        : 'This activation link is invalid.'
    return <ActivationRejected message={message} />
  }

  return (
    <RegistrationCard title="Activate your account">
      {activate.isError ? (
        <Alert tone="error">
          {status === 429
            ? 'Too many requests. Wait a moment and try again.'
            : isUnavailable(activate.error)
              ? 'Activation is temporarily unavailable. Try again in a minute.'
              : 'Activation couldn’t be completed. Try again.'}
        </Alert>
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
      <Link to="/sign-in">Back to sign in</Link>
    </RegistrationCard>
  )
}

function ActivationRejected({ message }: { message: string }) {
  const [showResend, setShowResend] = useState(false)
  return (
    <MessagePage
      picture={<BrokenLinkPicture size={64} />}
      title="This activation link doesn’t work"
      focusTitle
      action={
        showResend ? (
          <ResendActivation />
        ) : (
          <Button variant="accent" onClick={() => setShowResend(true)}>
            Send a new link
          </Button>
        )
      }
    >
      <p>{message}</p>
      <p>
        <Link to="/sign-in">Sign in</Link>
      </p>
      <p>
        <Link to="/register">Back to registration</Link>
      </p>
    </MessagePage>
  )
}

import { useMutation } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router'
import { HttpError } from '@/shared/http/httpClient'
import { Alert, Button } from '@/shared/ui'
import { registrationDemoEnabled, registrationService } from '../services/registrationService'
import { RegistrationCard, RegistrationUnavailable } from './RegistrationCard'

export function ActivationForm() {
  return registrationDemoEnabled ? <DemoActivation /> : <RegistrationUnavailable />
}

function DemoActivation() {
  const [params] = useSearchParams()
  const token = params.get('token')?.trim()
  const activate = useMutation({ mutationFn: registrationService.activate })
  const status = activate.error instanceof HttpError ? activate.error.status : undefined
  const invalid = !token || status === 400 || status === 404
  const expired = status === 410

  if (activate.isSuccess) {
    return (
      <RegistrationCard title="Account activated">
        <Alert tone="success">This sample activation succeeded.</Alert>
        <Link to="/sign-in">Continue to sign in</Link>
      </RegistrationCard>
    )
  }

  return (
    <RegistrationCard title="Activate your account">
      {invalid || expired ? (
        <>
          <Alert tone="error">
            {expired ? 'This activation link has expired.' : 'This activation link is invalid.'}
          </Alert>
          <Link to="/register">Back to registration</Link>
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

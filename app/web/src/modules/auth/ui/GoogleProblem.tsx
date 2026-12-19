import { isUnavailable } from '@/shared/http/httpClient'
import {
  BrokenLinkPicture,
  Button,
  buttonClassName,
  ClosedSignPicture,
  MessagePage,
} from '@/shared/ui'
import { authService } from '../services/authService'

/** A Google sign-in that can't go on: the service is down (S-02), or the ticket is old or used. */
export function GoogleProblem({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  if (isUnavailable(error)) {
    return (
      <MessagePage
        picture={<ClosedSignPicture size={64} />}
        title="Back in a moment"
        action={
          <Button variant="primary" onClick={onRetry}>
            Try again
          </Button>
        }
      >
        Sign-in can’t be reached right now. Your Google account is fine; try again in a few minutes.
      </MessagePage>
    )
  }
  return (
    <MessagePage
      picture={<BrokenLinkPicture size={64} />}
      title="This sign-in link doesn’t work any more"
      action={
        <a className={buttonClassName('accent')} href={authService.googleSignInUrl()}>
          Continue with Google
        </a>
      }
    >
      It may have run out or been used already. Continue with Google again to get a new one.
    </MessagePage>
  )
}

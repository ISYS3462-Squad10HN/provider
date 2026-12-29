import { isTemporary } from '@/shared/http/temporary'
import {
  BrokenLinkPicture,
  Button,
  buttonClassName,
  ClosedSignPicture,
  MessagePage,
} from '@/shared/ui'
import { authService } from '../services/authService'

/** A Google sign-in that can't go on: a failure that may pass (S-02), or the ticket is old, used or missing (null). */
export function GoogleProblem({
  error,
  busy = false,
  onRetry,
}: {
  error: unknown
  /** Trying again: the page stays until the answer comes. */
  busy?: boolean
  onRetry?: () => void
}) {
  if (error && isTemporary(error)) {
    return (
      <MessagePage
        picture={<ClosedSignPicture size={64} />}
        title="Back in a moment"
        action={
          <Button variant="primary" busy={busy} onClick={onRetry}>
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

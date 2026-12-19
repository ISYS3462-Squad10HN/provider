import { Link } from 'react-router'
import { buttonClassName, MessagePage, SignpostPicture } from '@/shared/ui'

// S-01: any address the app doesn't know.
export function NotFoundPage() {
  return (
    <MessagePage
      picture={<SignpostPicture size={64} />}
      title="Page not found"
      action={
        <Link className={buttonClassName('primary')} to="/bookings">
          Go to bookings
        </Link>
      }
    >
      The link may be old or mistyped.
    </MessagePage>
  )
}

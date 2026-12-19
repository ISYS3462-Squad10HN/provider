import { useState } from 'react'
import { useLocation } from 'react-router'
import { SignInForm } from '@/modules/auth'
import { Button, HourglassPicture, MessagePage } from '@/shared/ui'

export function SignInPage() {
  const expired = Boolean((useLocation().state as { expired?: boolean } | null)?.expired)
  const [read, setRead] = useState(false)

  // S-03: the session ran out while working. Say so first; signing in then returns to the same page.
  if (expired && !read) {
    return (
      <MessagePage
        picture={<HourglassPicture size={64} />}
        title="You were signed out"
        action={
          <Button variant="accent" onClick={() => setRead(true)}>
            Sign in
          </Button>
        }
      >
        For your security we sign you out after a while. Sign in again to carry on where you were.
      </MessagePage>
    )
  }
  return <SignInForm />
}

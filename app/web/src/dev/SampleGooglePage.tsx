import { Button, MessagePage, ProfileCardPicture } from '@/shared/ui'

/*
 * Development only: stands in for Google's sign-in pages when the sample backend runs. In real use the account
 * service sends the browser to Google, then back to /auth/callback?ticket=… the same way.
 */
export function SampleGooglePage() {
  const go = (kind: 'known' | 'new' | 'noemail') =>
    location.assign(`/auth/callback?ticket=mock-${kind}-${Date.now()}`)

  return (
    <MessagePage
      picture={<ProfileCardPicture size={64} />}
      title="Sample Google sign-in"
      action={
        <div style={{ display: 'grid', gap: '0.5rem', justifyItems: 'center' }}>
          <Button variant="accent" onClick={() => go('known')}>
            Existing account
          </Button>
          <Button variant="secondary" onClick={() => go('new')}>
            New provider
          </Button>
          <Button variant="secondary" onClick={() => go('noemail')}>
            New provider, no email from Google
          </Button>
        </div>
      }
    >
      Development only. With the real backend this is Google’s own page.
    </MessagePage>
  )
}

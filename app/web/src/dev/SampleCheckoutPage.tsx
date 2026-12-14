import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { httpClient } from '@/shared/http/httpClient'
import { Button, PageMessage, ReceiptDonePicture } from '@/shared/ui'

/*
 * Development only: stands in for the payment provider's page so the Partner network flow (W-10 → pay →
 * W-11) can be tried with the sample backend. In real use the backend's checkout address is Stripe Checkout
 * (test mode), which sends the browser back to /subscription/return the same way.
 */
export function SampleCheckoutPage() {
  const [params] = useSearchParams()
  const session = params.get('session') ?? ''
  const [busy, setBusy] = useState(false)

  const pay = async () => {
    setBusy(true)
    await httpClient.post(`/dev-checkout/${encodeURIComponent(session)}/pay`)
    location.assign(`/subscription/return?session_id=${encodeURIComponent(session)}`)
  }
  const cancel = () =>
    location.assign(
      `/subscription/return?session_id=${encodeURIComponent(session)}&result=cancelled`,
    )

  return (
    <main style={{ padding: '2rem 1rem' }}>
      <PageMessage
        picture={<ReceiptDonePicture size={64} />}
        title="Sample payment page"
        action={
          <div
            style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'center' }}
          >
            <Button variant="secondary" onClick={cancel} disabled={busy}>
              Cancel
            </Button>
            <Button variant="accent" onClick={pay} busy={busy}>
              Pay USD 200.00
            </Button>
          </div>
        }
      >
        Development only. With the real backend this is Stripe’s secure page (test mode). Nothing is
        charged here.
      </PageMessage>
    </main>
  )
}

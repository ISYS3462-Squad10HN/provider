import { useSearchParams } from 'react-router'
import { formatPeriod, formatFee } from '@/modules/subscription/ui/format'
import { formatDate } from '@/shared/format'
import { PageMessage, ReceiptDonePicture } from '@/shared/ui'

/*
 * Development only: stands in for the payment provider's receipt page, which the Receipt links in W-10's
 * payments open in a new tab. With the real backend the link is Stripe's own receipt (stored with each payment).
 */
export function SampleReceiptPage() {
  const [params] = useSearchParams()
  const paid = params.get('paid')
  const from = params.get('from')
  const to = params.get('to')
  const amount = Number(params.get('amount') ?? 200)

  return (
    <main style={{ padding: '2rem 1rem' }}>
      <PageMessage picture={<ReceiptDonePicture size={64} />} title="Sample receipt">
        <p>
          Sakura Stay Co. paid {formatFee(amount, 'USD')}
          {paid ? ` on ${formatDate(paid)}` : ''} for Partner network
          {from && to ? `, ${formatPeriod(from, to)}` : ''}.
        </p>
        <p style={{ marginTop: '0.75rem' }}>
          Development only. With the real backend this link opens Stripe’s receipt for the payment.
        </p>
      </PageMessage>
    </main>
  )
}

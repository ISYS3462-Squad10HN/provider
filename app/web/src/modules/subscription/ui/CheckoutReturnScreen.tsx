import { Link, useSearchParams } from 'react-router'
import { formatDate } from '@/shared/format'
import {
  BrokenLinkPicture,
  Button,
  buttonClassName,
  HourglassPicture,
  PageMessage,
  ReceiptCancelledPicture,
  ReceiptDonePicture,
} from '@/shared/ui'
import { useCheckoutResult } from '../hooks/usePartnerNetwork'
import styles from './CheckoutReturnScreen.module.css'
import { formatFee } from './format'

/**
 * W-11: where Stripe sends the receptionist back (PP-PMS-S01). Stripe's success address carries
 * `?session_id=…`; its cancel address adds `&result=cancelled`. The page asks the backend for the real
 * result, because only the payment provider's confirmation counts, not the address.
 */
export function CheckoutReturnScreen() {
  const [params] = useSearchParams()
  const sessionId = params.get('session_id')
  const cancelled = params.get('result') === 'cancelled'
  const result = useCheckoutResult(cancelled ? null : sessionId)

  // Good news or a next step: indigo. Nothing happened or something went wrong: black (DESIGN.md §6.3).
  const back = (tone: 'accent' | 'primary') => (
    <Link className={buttonClassName(tone)} to="/subscription">
      Back to Partner network
    </Link>
  )

  if (cancelled) {
    return (
      <PageMessage
        picture={<ReceiptCancelledPicture size={64} />}
        title="Payment cancelled"
        action={back('primary')}
      >
        Nothing was charged. You can subscribe any time.
      </PageMessage>
    )
  }

  // Only a definite "not known" (4xx) or a missing id: a failed check is not an answer, so it keeps confirming.
  if (!sessionId || result.notFound) {
    return (
      <PageMessage
        picture={<BrokenLinkPicture size={64} />}
        title="We couldn’t find this payment"
        action={back('primary')}
      >
        The link may be incomplete. If you paid, your subscription shows on the Partner network page
        within a few minutes.
      </PageMessage>
    )
  }

  if (result.gaveUp) {
    return (
      <PageMessage
        picture={<HourglassPicture size={64} />}
        title="This is taking longer than usual"
        action={
          <div className={styles.actions}>
            <Button variant="secondary" busy={result.checking} onClick={result.checkAgain}>
              Check again
            </Button>
            {back('primary')}
          </div>
        }
      >
        Your payment is still being confirmed, so you don’t need to pay again. Your subscription
        shows on the Partner network page once it’s confirmed.
      </PageMessage>
    )
  }

  const data = result.data
  if (!data) {
    return (
      <div role="status" aria-live="polite">
        <PageMessage picture={<HourglassPicture size={64} />} title="Confirming your payment">
          This usually takes a few seconds. Please keep this page open; you don’t need to pay again.
        </PageMessage>
      </div>
    )
  }

  if (data.status === 'PAID') {
    return (
      <PageMessage
        picture={<ReceiptDonePicture size={64} />}
        title="Partner network is on"
        action={back('accent')}
      >
        {/* The amount in bold: after "Paid" the narrow space alone runs the words together. */}
        Paid <b className={styles.amount}>{formatFee(data.amount, data.currency)}</b>.
        {data.validUntil
          ? ` Your rooms show on partner booking sites until ${formatDate(data.validUntil)}.`
          : ''}
      </PageMessage>
    )
  }

  return (
    <PageMessage
      picture={<ReceiptCancelledPicture size={64} />}
      title={data.status === 'CANCELLED' ? 'Payment cancelled' : 'Payment didn’t go through'}
      action={back('primary')}
    >
      {data.status === 'CANCELLED'
        ? 'Nothing was charged. You can subscribe any time.'
        : 'Nothing was charged. Try again from the Partner network page, or use another card.'}
    </PageMessage>
  )
}

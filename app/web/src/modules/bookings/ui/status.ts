import type { Booking, BookingStatus, PaymentStatus } from '../services/bookingService'
import { formatDate, formatMoney } from './format'

export const bookingStatus: Record<BookingStatus, { short: string }> = {
  PENDING: { short: 'Pending' },
  CONFIRMED: { short: 'Confirmed' },
  CANCELLED: { short: 'Cancelled' },
}

/** Payment words for the Refund column. */
export const paymentStatus: Record<PaymentStatus, { label: string }> = {
  HELD: { label: 'Held' },
  RELEASED: { label: 'Paid to you' },
  REFUNDED: { label: 'Refunded' },
  REFUND_PENDING: { label: 'Refund pending' },
  FAILED: { label: 'Refund failed' },
}

export type SummaryTone = 'waiting' | 'done' | 'ended' | 'problem'

export interface StatusSummary {
  tone: SummaryTone
  title: string
  detail: string
}

/** The Customer Portal passes on the payment provider's code, such as EXPIRED_CARD. Any code can come, or none. */
export function refundReason(reason: string | null | undefined) {
  const words = reason?.trim().replace(/\.$/, '') ?? ''
  if (/\s/.test(words)) return words
  const plain = words.replace(/[_-]+/g, ' ').trim().toLowerCase()
  return plain && plain !== 'unknown' ? plain : null
}

/** The booking's state and its money in one sentence pair, for the top of the panel. */
export function statusSummary(b: Booking): StatusSummary {
  const money = formatMoney(b.totalPrice, b.currency)
  const on = b.decidedAt ? ` ${formatDate(b.decidedAt)}` : ''

  if (b.status === 'PENDING') {
    return {
      tone: 'waiting',
      title: 'Waiting for your approval',
      detail: `${money} is held. Approve to receive it, or cancel to refund the guest.`,
    }
  }
  if (b.status === 'CONFIRMED') {
    // The booking stands. Only the payout went wrong, and the service gets no reason for that.
    if (b.paymentStatus === 'FAILED')
      return {
        tone: 'problem',
        title: `Confirmed${on}`,
        detail: `Paying you ${money} failed. The booking still stands.`,
      }
    return {
      tone: 'done',
      title: `Confirmed${on}`,
      detail:
        b.paymentStatus === 'RELEASED' ? `${money} paid to you.` : 'Payment release is pending.',
    }
  }

  const title = `Cancelled by ${b.cancelledBy === 'CUSTOMER' ? 'the guest' : 'you'}${on}`
  const refund = b.refundAmount == null ? null : formatMoney(b.refundAmount, b.currency)
  const refundLabel = refund ? `Refund of ${refund}` : 'Refund'
  if (b.paymentStatus === 'FAILED') {
    const reason = refundReason(b.refundFailureReason)
    return {
      tone: 'problem',
      title,
      detail: `${refundLabel} failed${reason ? `: ${reason}` : ''}.`,
    }
  }
  if (b.paymentStatus === 'REFUND_PENDING') {
    return { tone: 'ended', title, detail: `${refundLabel} to the guest is on its way.` }
  }
  return {
    tone: 'ended',
    title,
    detail:
      b.paymentStatus === 'REFUNDED'
        ? refund
          ? `${refund} refunded to the guest.`
          : 'Refund sent to the guest.'
        : 'Refund confirmation is pending.',
  }
}

/** What the receptionist may do with a booking in its current state. */
export function allowedActions(booking: Booking) {
  return {
    approve: booking.status === 'PENDING' && !booking.archived,
    cancel: booking.status !== 'CANCELLED' && !booking.archived,
    // A pending booking still holds the guest's money, so it must be decided before it can be archived.
    archive: !booking.archived && booking.status !== 'PENDING',
  }
}

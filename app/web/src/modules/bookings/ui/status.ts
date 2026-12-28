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
    return {
      tone: 'done',
      title: `Confirmed${on}`,
      detail:
        b.paymentStatus === 'RELEASED' ? `${money} paid to you.` : 'Payment release is pending.',
    }
  }

  const title = `Cancelled by ${b.cancelledBy === 'CUSTOMER' ? 'the guest' : 'you'}${on}`
  if (b.paymentStatus === 'FAILED') {
    return {
      tone: 'problem',
      title,
      detail: `Refund of ${money} failed${b.refundFailureReason ? `: ${b.refundFailureReason}` : '.'}`,
    }
  }
  if (b.paymentStatus === 'REFUND_PENDING') {
    return { tone: 'ended', title, detail: `Refund of ${money} to the guest is on its way.` }
  }
  return {
    tone: 'ended',
    title,
    detail:
      b.paymentStatus === 'REFUNDED'
        ? `${money} refunded to the guest.`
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

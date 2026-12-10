import type { ConfirmOptions } from '@/headless/ConfirmDialog'
import { Button, Card } from '@/shared/ui'
import type { BookingAction } from '../hooks/useBookingActions'
import type { Booking } from '../services/bookingService'
import { formatDate, formatMoney } from './format'

interface BookingDetailPanelProps {
  booking: Booking
  onAction: (action: BookingAction, id: string) => Promise<void>
  askConfirm: (options: ConfirmOptions) => void
  onClose: () => void
}

// One booking in detail, with the actions its status allows.
export function BookingDetailPanel({
  booking,
  onAction,
  askConfirm,
  onClose,
}: BookingDetailPanelProps) {
  const canApprove = booking.status === 'PENDING' && !booking.archived
  const canCancel = booking.status !== 'CANCELLED' && !booking.archived
  // A pending booking still holds the guest's money, so it must be decided before it can be archived.
  const canArchive = !booking.archived && booking.status !== 'PENDING'

  return (
    <Card className="booking-detail" aria-label={`Booking for ${booking.guestName}`}>
      <div className="booking-detail__head">
        <h2>{booking.guestName}</h2>
        <Button variant="ghost" onClick={onClose} aria-label="Close details">
          ✕
        </Button>
      </div>
      <dl className="details">
        <dt>Room</dt>
        <dd>
          {booking.branchName} · {booking.roomName} × {booking.roomCount}
        </dd>
        <dt>Stay</dt>
        <dd>
          {formatDate(booking.checkIn)} – {formatDate(booking.checkOut)}
        </dd>
        <dt>Total</dt>
        <dd>{formatMoney(booking.totalPrice, booking.currency)}</dd>
        <dt>Payment</dt>
        <dd>{booking.paymentStatus.toLowerCase()}</dd>
        <dt>Requested</dt>
        <dd>{formatDate(booking.createdAt)}</dd>
      </dl>
      <div className="booking-detail__actions">
        {canApprove ? (
          <Button
            variant="accent"
            onClick={() =>
              askConfirm({
                title: 'Approve booking?',
                message: `The held payment is released to you and ${booking.guestName} is told the booking is confirmed.`,
                confirmLabel: 'Approve',
                onConfirm: () => onAction('approve', booking.id),
              })
            }
          >
            Approve booking
          </Button>
        ) : null}
        {canCancel ? (
          <Button
            variant="danger"
            onClick={() =>
              askConfirm({
                title: 'Cancel booking?',
                message: `The rooms are freed and ${booking.guestName} gets a full refund. This cannot be undone.`,
                confirmLabel: 'Cancel booking',
                cancelLabel: 'Keep booking',
                danger: true,
                onConfirm: () => onAction('cancel', booking.id),
              })
            }
          >
            Cancel booking
          </Button>
        ) : null}
        {canArchive ? (
          <Button
            variant="secondary"
            onClick={() =>
              askConfirm({
                title: 'Archive booking?',
                message: 'It moves to the Archived tab. The booking itself does not change.',
                confirmLabel: 'Archive',
                onConfirm: () => onAction('archive', booking.id),
              })
            }
          >
            Archive
          </Button>
        ) : null}
      </div>
    </Card>
  )
}

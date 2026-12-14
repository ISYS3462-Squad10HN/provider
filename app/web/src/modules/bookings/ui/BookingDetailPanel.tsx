import { useState } from 'react'
import type { ConfirmOptions } from '@/headless/ConfirmDialog'
import { HttpError } from '@/shared/http/httpClient'
import {
  Alert,
  ArchiveButton,
  Button,
  CopyButton,
  SidePanel,
  SidePanelActions,
  SidePanelLoading,
  StatusMark,
  type StatusKind,
} from '@/shared/ui'
import { useBooking } from '../hooks/useBooking'
import { useBookingActions, type BookingAction } from '../hooks/useBookingActions'
import type { Booking } from '../services/bookingService'
import styles from './BookingDetailPanel.module.css'
import {
  formatDate,
  formatGuests,
  formatMoney,
  formatWhen,
  nightsBetween,
  plural,
  roomLabel,
} from './format'
import { allowedActions, statusSummary, type SummaryTone } from './status'

interface BookingDetailPanelProps {
  id: string
  askConfirm: (options: ConfirmOptions) => void
  onClose: () => void
}

// The booking's tones on the shared marks (cancelled = grey cross).
const marks: Record<SummaryTone, StatusKind> = {
  waiting: 'waiting',
  done: 'done',
  ended: 'cancelled',
  problem: 'problem',
}

function StatusBlock({ booking }: { booking: Booking }) {
  const summary = statusSummary(booking)
  return (
    <div className={`${styles.statusBlock} ${styles[summary.tone]}`} role="status">
      <StatusMark kind={marks[summary.tone]} size={28} />
      <div>
        <p className={styles.statusTitle}>{summary.title}</p>
        <p className={styles.statusDetail}>
          {summary.detail}
          {booking.archived ? ' Archived.' : ''}
        </p>
      </div>
    </div>
  )
}

/** One booking in detail, with the actions its state allows (W-02). */
export function BookingDetailPanel({ id, askConfirm, onClose }: BookingDetailPanelProps) {
  const query = useBooking(id)
  const runAction = useBookingActions()
  const [changed, setChanged] = useState(false)
  const missing = query.error instanceof HttpError && query.error.status === 404
  const booking = missing ? undefined : query.data

  // The status block shows the result, so no separate success message.
  const act = (action: BookingAction) => async () => {
    setChanged(false)
    // A stale decision closes the confirmation once the queries have refreshed.
    const updated = await runAction(action, id)
    if (!updated) setChanged(true)
  }

  const nights = booking ? nightsBetween(booking.checkIn, booking.checkOut) : 0

  return (
    <SidePanel title={booking?.guestName ?? 'Booking'} onClose={onClose}>
      {missing ? <Alert tone="error">This booking is no longer available.</Alert> : null}
      {query.isError && !missing ? (
        <Alert
          tone="error"
          action={
            <Button variant="secondary" size="small" onClick={() => void query.refetch()}>
              Try again
            </Button>
          }
        >
          Couldn’t load this booking.
        </Alert>
      ) : null}
      {changed && booking && !query.isError ? (
        <Alert tone="warning">
          This booking has changed. Review the latest details before taking action.
        </Alert>
      ) : null}

      {query.isPending ? <SidePanelLoading>Loading booking…</SidePanelLoading> : null}

      {booking ? (
        <>
          <StatusBlock booking={booking} />

          <section className={styles.section} aria-labelledby="panel-guest">
            <h3 id="panel-guest">Guest</h3>
            <dl className={styles.list}>
              <dt>Email</dt>
              <dd className={styles.withCopy}>
                <a href={`mailto:${booking.guestEmail}`}>{booking.guestEmail}</a>
                <CopyButton value={booking.guestEmail} label="Copy email" />
              </dd>
              <dt>Membership</dt>
              <dd>
                {booking.premiumMember ? (
                  <span className={styles.premium}>Premium</span>
                ) : (
                  'Standard'
                )}
              </dd>
            </dl>
          </section>

          <section className={styles.section} aria-labelledby="panel-booking">
            <h3 id="panel-booking">Booking details</h3>
            <dl className={styles.list}>
              <dt>Branch</dt>
              <dd>{booking.branchName}</dd>
              <dt>Room</dt>
              <dd>{roomLabel(booking)}</dd>
              <dt>Check-in</dt>
              <dd>{formatDate(booking.checkIn)}</dd>
              <dt>Check-out</dt>
              <dd>
                {formatDate(booking.checkOut)}
                <span className={styles.aside}>{plural(nights, 'night')}</span>
              </dd>
              <dt>Guests</dt>
              <dd>{formatGuests(booking.adults, booking.children)}</dd>
              <dt>Booking ID</dt>
              <dd className={styles.withCopy}>
                <span className={styles.id}>{booking.id}</span>
                <CopyButton value={booking.id} label="Copy booking ID" />
              </dd>
            </dl>
          </section>

          <section className={styles.section} aria-labelledby="panel-price">
            <h3 id="panel-price">Price</h3>
            <dl className={styles.list}>
              <dt>
                {formatMoney(booking.nightlyPrice, booking.currency)} × {plural(nights, 'night')}
                {booking.roomCount > 1 ? ` × ${booking.roomCount} rooms` : ''}
              </dt>
              <dd className={styles.num}>
                {formatMoney(
                  booking.totalPrice + (booking.discount?.amount ?? 0),
                  booking.currency,
                )}
              </dd>
              {booking.discount ? (
                <>
                  <dt>Premium discount ({booking.discount.name})</dt>
                  <dd className={`${styles.num} ${styles.discount}`}>
                    −{formatMoney(booking.discount.amount, booking.currency)}
                  </dd>
                </>
              ) : null}
              <dt className={styles.total}>Total</dt>
              <dd className={`${styles.num} ${styles.total}`}>
                {formatMoney(booking.totalPrice, booking.currency)}
              </dd>
            </dl>
          </section>

          <section className={styles.section} aria-labelledby="panel-history">
            <h3 id="panel-history">History</h3>
            <ul className={styles.history}>
              {booking.history.map((event, i) => (
                <li key={i}>
                  <span className={styles.when}>{formatWhen(event.at)}</span>
                  <span>{event.text}</span>
                </li>
              ))}
            </ul>
          </section>

          {!query.isError ? <Actions booking={booking} askConfirm={askConfirm} act={act} /> : null}
        </>
      ) : null}
    </SidePanel>
  )
}

interface ActionsProps {
  booking: Booking
  askConfirm: (options: ConfirmOptions) => void
  act: (action: BookingAction) => () => Promise<void>
}

function Actions({ booking, askConfirm, act }: ActionsProps) {
  const can = allowedActions(booking)
  if (!can.approve && !can.cancel && !can.archive) return null
  const money = formatMoney(booking.totalPrice, booking.currency)

  return (
    <SidePanelActions>
      {can.approve ? (
        <Button
          variant="accent"
          onClick={() =>
            askConfirm({
              title: 'Approve booking?',
              message: `This confirms ${booking.guestName}’s booking and requests release of the held payment of ${money}.`,
              confirmLabel: 'Approve booking',
              accent: true,
              onConfirm: act('approve'),
            })
          }
        >
          Approve booking
        </Button>
      ) : null}
      {can.cancel ? (
        <Button
          variant="danger"
          onClick={() =>
            askConfirm({
              title: 'Cancel booking?',
              message: `This frees the rooms and requests a full refund of ${money} for ${booking.guestName}. This can’t be undone.`,
              confirmLabel: 'Cancel booking',
              cancelLabel: 'Keep booking',
              danger: true,
              onConfirm: act('cancel'),
            })
          }
        >
          Cancel booking
        </Button>
      ) : null}
      {can.archive ? (
        // Same Archive as the room list; the confirm matches "Archive room" (red, names the thing).
        <ArchiveButton
          size="medium"
          onClick={() =>
            askConfirm({
              title: `Archive ${booking.guestName}’s booking?`,
              message:
                'It moves to the Archived tab and can’t be moved back. The booking itself does not change.',
              confirmLabel: 'Archive booking',
              cancelLabel: 'Keep booking',
              danger: true,
              onConfirm: act('archive'),
            })
          }
        >
          Archive booking
        </ArchiveButton>
      ) : null}
    </SidePanelActions>
  )
}

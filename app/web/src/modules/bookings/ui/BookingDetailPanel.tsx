import { useEffect, useRef } from 'react'
import type { ConfirmOptions } from '@/headless/ConfirmDialog'
import { Alert, Button, CopyButton, IconButton } from '@/shared/ui'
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

const icons: Record<SummaryTone, string> = {
  waiting: 'M12 7v5l3 2',
  done: 'm7.5 12.5 3 3 6-6.5',
  ended: 'M8.5 8.5l7 7M15.5 8.5l-7 7',
  problem: 'M12 7.5v5.5M12 16.5v.01',
}

function StatusBlock({ booking }: { booking: Booking }) {
  const summary = statusSummary(booking)
  return (
    <div className={`${styles.statusBlock} ${styles[summary.tone]}`} role="status">
      <svg
        className={styles.statusIcon}
        viewBox="0 0 24 24"
        width="28"
        height="28"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="11" />
        <path d={icons[summary.tone]} />
      </svg>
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

/**
 * One booking in detail, with the actions its state allows.
 * Wide screens: a column beside the list. Tablets: slides over from the right. Phones: a sheet from the bottom.
 */
export function BookingDetailPanel({ id, askConfirm, onClose }: BookingDetailPanelProps) {
  const query = useBooking(id)
  const runAction = useBookingActions()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const booking = query.data

  // Move focus into the panel when it opens, and let Esc close it.
  useEffect(() => {
    headingRef.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  // The status block shows the result, so no separate success message.
  const act = (action: BookingAction) => async () => {
    await runAction(action, id)
  }

  const nights = booking ? nightsBetween(booking.checkIn, booking.checkOut) : 0

  return (
    <>
      <div className={styles.backdrop} onClick={onClose} aria-hidden="true" />
      <aside className={styles.panel} aria-labelledby="booking-panel-title">
        <div className={styles.head}>
          <h2 id="booking-panel-title" ref={headingRef} tabIndex={-1}>
            {booking?.guestName ?? 'Booking'}
          </h2>
          <IconButton icon="close" label="Close" onClick={onClose} />
        </div>

        {query.isError ? (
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

        {query.isPending ? (
          <div className={styles.loading} role="status">
            Loading booking…
          </div>
        ) : null}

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

            <Actions booking={booking} askConfirm={askConfirm} act={act} />
          </>
        ) : null}
      </aside>
    </>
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
    <div className={styles.actions}>
      {can.approve ? (
        <Button
          variant="accent"
          onClick={() =>
            askConfirm({
              title: 'Approve booking?',
              message: `The held payment of ${money} is released to you and ${booking.guestName} is told the booking is confirmed.`,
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
              message: `The rooms are freed and ${booking.guestName} gets a full refund of ${money}. This can’t be undone.`,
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
        <Button
          variant="secondary"
          onClick={() =>
            askConfirm({
              title: 'Archive booking?',
              message: 'It moves to the Archived tab. The booking itself does not change.',
              confirmLabel: 'Archive',
              onConfirm: act('archive'),
            })
          }
        >
          Archive
        </Button>
      ) : null}
    </div>
  )
}

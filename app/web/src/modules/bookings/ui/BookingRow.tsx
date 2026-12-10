import type { Booking } from '../services/bookingService'
import { formatDate } from './format'

interface BookingRowProps {
  booking: Booking
  selected: boolean
  onSelect: (booking: Booking) => void
}

// How one booking looks in the list.
export function BookingRow({ booking, selected, onSelect }: BookingRowProps) {
  return (
    <button
      type="button"
      className={`booking-row${selected ? ' is-selected' : ''}`}
      aria-pressed={selected}
      onClick={() => onSelect(booking)}
    >
      <span className="booking-row__guest">{booking.guestName}</span>
      <span className="booking-row__room">
        {booking.branchName} · {booking.roomName} × {booking.roomCount}
      </span>
      <span className="booking-row__dates">
        {formatDate(booking.checkIn)} – {formatDate(booking.checkOut)}
      </span>
      <span className={`badge badge--${booking.paymentStatus.toLowerCase()}`}>
        {booking.paymentStatus.toLowerCase()}
      </span>
    </button>
  )
}

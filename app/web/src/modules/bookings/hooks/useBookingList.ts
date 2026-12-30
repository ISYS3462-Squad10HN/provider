import { useCallback } from 'react'
import { bookingService, type BookingListFilter } from '../services/bookingService'

export const bookingKeys = {
  all: ['bookings'] as const,
  list: (filter: BookingListFilter) => ['bookings', 'list', filter] as const,
  counts: (branchId: string | null, country?: BookingListFilter['country']) =>
    ['bookings', 'counts', branchId, country] as const,
  one: (id: string) => ['bookings', 'one', id] as const,
}

// Gives PagedTable what it needs to load one tab page by page.
export function useBookingList(filter: BookingListFilter) {
  const loadPage = useCallback(
    (cursor: string | null) => bookingService.list(filter, cursor),
    [filter],
  )
  return { queryKey: bookingKeys.list(filter), loadPage }
}

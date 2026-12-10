import { useCallback } from 'react'
import { bookingService, type BookingTab } from '../services/bookingService'

export const bookingKeys = {
  all: ['bookings'] as const,
  tab: (tab: BookingTab) => ['bookings', tab] as const,
}

// Gives PagedTable what it needs to load one tab page by page.
export function useBookingList(tab: BookingTab) {
  const loadPage = useCallback((cursor: string | null) => bookingService.list(tab, cursor), [tab])
  return { queryKey: bookingKeys.tab(tab), loadPage }
}

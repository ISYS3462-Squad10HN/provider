import { useQuery } from '@tanstack/react-query'
import { bookingService } from '../services/bookingService'
import { bookingKeys } from './useBookingList'

/** Bookings per tab, for the tab labels and the menu badge. */
export function useBookingCounts(branchId: string | null = null) {
  return useQuery({
    queryKey: bookingKeys.counts(branchId),
    queryFn: () => bookingService.counts(branchId),
    refetchInterval: 60_000,
  })
}

/** Bookings waiting for a decision, shown next to "Bookings" in the menu. */
export function usePendingCount() {
  return useBookingCounts().data?.PENDING
}

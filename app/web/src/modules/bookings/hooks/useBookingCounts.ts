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

/** Bookings waiting for a decision: all of them (next to "Bookings" in the menu), or one branch's (its tile). */
export function usePendingCount(branchId: string | null = null) {
  return useBookingCounts(branchId).data?.PENDING
}

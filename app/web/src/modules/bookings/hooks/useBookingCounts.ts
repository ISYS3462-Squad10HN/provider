import { useQuery } from '@tanstack/react-query'
import { bookingService, type BookingListFilter } from '../services/bookingService'
import { bookingKeys } from './useBookingList'

/** Bookings per tab, for the tab labels and the menu badge. */
export function useBookingCounts(
  branchId: string | null = null,
  country?: BookingListFilter['country'],
) {
  return useQuery({
    queryKey: bookingKeys.counts(branchId, country),
    queryFn: () => bookingService.counts(branchId, country),
    refetchInterval: 60_000,
  })
}

/** Bookings waiting for a decision: all of them (next to "Bookings" in the menu), or one branch's (its tile). */
export function usePendingCount(branchId: string | null = null) {
  return useBookingCounts(branchId).data?.PENDING
}

/** No booking has come yet, in any tab. Also true when the counts can't be read: then other data has to tell. */
export function useNoBookingsYet() {
  // `isFetched`, not `isPending`: after a failure every later try would count as "not known yet" again.
  const { data, isFetched } = useBookingCounts()
  return isFetched && !(data && Object.values(data).some((count) => count > 0))
}

import { useQuery } from '@tanstack/react-query'
import { bookingService } from '../services/bookingService'
import { bookingKeys } from './useBookingList'

/** One booking, for the detail panel. The list puts the row in the cache first, so it opens at once. */
export function useBooking(id: string | undefined) {
  return useQuery({
    queryKey: bookingKeys.one(id ?? ''),
    queryFn: () => bookingService.get(id!),
    enabled: Boolean(id),
  })
}

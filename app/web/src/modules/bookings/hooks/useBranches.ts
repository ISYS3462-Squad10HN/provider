import { useQuery } from '@tanstack/react-query'
import { bookingService } from '../services/bookingService'

/** The provider's branches, for the branch filter. */
export function useBranches() {
  return useQuery({
    queryKey: ['branches', 'options'],
    queryFn: bookingService.branches,
    staleTime: 5 * 60_000,
  })
}

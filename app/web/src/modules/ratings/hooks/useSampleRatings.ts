import { useQuery } from '@tanstack/react-query'
import { getSampleRatings } from '../services/ratingStatistics'

export function useSampleRatings(providerId: string) {
  return useQuery({
    queryKey: ['ratings', 'sampleStatistics', providerId],
    queryFn: ({ signal }) => getSampleRatings(providerId, signal),
    enabled: false,
    retry: false,
  })
}

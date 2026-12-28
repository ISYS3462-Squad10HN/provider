import { urls } from '@/shared/config/urls'
import { httpClient } from '@/shared/http/httpClient'

// Aggregate-only reply from the pinned Customer–Provider AsyncAPI.
export interface ProviderRatingStatistics {
  providerId: string
  overallRating: number | null
  overallRatingCount: number
  subcategories: {
    category: 'SERVICE' | 'FRIENDLINESS' | 'ROOM'
    averageScore: number | null
    ratingCount: number
    presetOptions: {
      starGroup: '1_2_STARS' | '3_STARS' | '4_5_STARS'
      optionCode: string
      label: string
      selectionCount: number
      percentage: number
    }[]
  }[]
}

export type RatingStatisticsReply =
  | { status: 'SUCCESS'; providers: ProviderRatingStatistics[] }
  | { status: 'FAILURE'; providers: []; error: { errorCode: string } }

export async function getSampleRatings(providerId: string, signal: AbortSignal) {
  const reply = await httpClient.get<RatingStatisticsReply>(urls.ratings.sampleStatistics, {
    asProvider: providerId,
    signal,
  })
  const statistics =
    reply.status === 'SUCCESS' && reply.providers.find((entry) => entry.providerId === providerId)
  if (!statistics) throw new Error('Ratings unavailable')
  return statistics
}

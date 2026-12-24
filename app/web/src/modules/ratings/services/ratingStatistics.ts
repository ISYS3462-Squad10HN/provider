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

export async function loadSampleRatings(providerId: string): Promise<RatingStatisticsReply> {
  const fixture = sessionStorage.getItem('mock-ratings')
  await new Promise((resolve) => setTimeout(resolve, 350))
  if (fixture === 'unavailable') {
    return {
      status: 'FAILURE',
      providers: [],
      error: { errorCode: 'ERR_RATING_SHARD_UNAVAILABLE' },
    }
  }
  if (fixture === 'empty') {
    return {
      status: 'SUCCESS',
      providers: [{ providerId, overallRating: null, overallRatingCount: 0, subcategories: [] }],
    }
  }
  return {
    status: 'SUCCESS',
    providers: [
      {
        providerId,
        overallRating: 4.7,
        overallRatingCount: 42,
        subcategories: [
          {
            category: 'SERVICE',
            averageScore: 4.8,
            ratingCount: 40,
            presetOptions: [
              {
                starGroup: '4_5_STARS',
                optionCode: 'SERVICE_FOOD_DELICIOUS',
                label: 'The food is delicious',
                selectionCount: 21,
                percentage: 60,
              },
            ],
          },
          { category: 'FRIENDLINESS', averageScore: 4.9, ratingCount: 39, presetOptions: [] },
          { category: 'ROOM', averageScore: 4.6, ratingCount: 41, presetOptions: [] },
        ],
      },
    ],
  }
}

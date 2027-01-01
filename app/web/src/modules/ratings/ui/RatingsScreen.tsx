import { useQuery, useQueryClient } from '@tanstack/react-query'
import { loadFailed } from '@/shared/http/loadError'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { Button, Card, LoadError, PageHeader } from '@/shared/ui'
import { PartnerComments } from '@/modules/catalogue'
import { searchKeys } from '@/modules/catalogue/hooks/useRoomSearch'
import {
  catalogueService,
  type ProviderRatingStatistics,
} from '@/modules/catalogue/services/catalogueService'
import styles from './RatingsScreen.module.css'

const categoryNames = { SERVICE: 'Service', FRIENDLINESS: 'Friendliness', ROOM: 'Room' }
const starGroupNames = { '1_2_STARS': '1–2 stars', '3_STARS': '3 stars', '4_5_STARS': '4–5 stars' }

function RatingCounts({ average, count }: { average?: number | null; count?: number | null }) {
  return (
    <p className={styles.score}>
      <strong>{average == null ? 'No ratings' : `${average.toFixed(1)} / 5`}</strong>
      {average != null && count != null && (
        <span>
          {count.toLocaleString('en')} {count === 1 ? 'rating' : 'ratings'}
        </span>
      )}
    </p>
  )
}

function Statistics({ statistics }: { statistics: ProviderRatingStatistics }) {
  if (statistics.overallRatingCount === 0) return <Card>No ratings yet.</Card>

  return (
    <div className={styles.grid}>
      <Card>
        <h2>Overall</h2>
        <RatingCounts average={statistics.overallRating} count={statistics.overallRatingCount} />
      </Card>
      {statistics.subcategories?.map(({ category, averageScore, ratingCount, presetOptions }) => (
        <Card key={category}>
          <h2>{categoryNames[category]}</h2>
          <RatingCounts average={averageScore} count={ratingCount} />
          {presetOptions?.length ? (
            <ul className={styles.presets}>
              {presetOptions.map((option) => (
                <li key={`${option.starGroup}:${option.optionCode ?? option.label}`}>
                  <strong>{option.label}</strong>
                  <span>
                    {starGroupNames[option.starGroup]} · {option.selectionCount} selected ·{' '}
                    {option.percentage}%
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </Card>
      ))}
    </div>
  )
}

function RatingsRequest({ providerId }: { providerId: string }) {
  const queryClient = useQueryClient()
  const request = useQuery({
    queryKey: ['own-rating-statistics', providerId],
    queryFn: async () => {
      const rows = await catalogueService.ratingStatistics([providerId], providerId)
      const statistics = rows.find((entry) => entry.providerId === providerId)
      if (!statistics) throw new Error('Ratings unavailable')
      return statistics
    },
    retry: false,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  return (
    <>
      <PageHeader
        title="Ratings"
        actions={
          <Button
            variant="primary"
            busy={request.isFetching}
            onClick={() => {
              void request.refetch()
              void queryClient.invalidateQueries({ queryKey: searchKeys.comments(providerId) })
            }}
          >
            Refresh ratings
          </Button>
        }
      />
      <div className={styles.content}>
        {loadFailed(request) ? (
          <LoadError query={request}>Ratings are temporarily unavailable.</LoadError>
        ) : request.isPending ? (
          <p role="status">Requesting ratings…</p>
        ) : null}
        {request.data && <Statistics statistics={request.data} />}
        <Card>
          <h2>Comments</h2>
          <PartnerComments providerId={providerId} />
        </Card>
      </div>
    </>
  )
}

export function RatingsScreen() {
  const providerId = useSessionStore((session) => session.provider?.id)
  if (providerId) return <RatingsRequest key={providerId} providerId={providerId} />
  return (
    <>
      <PageHeader title="Ratings" />
      <Card>Rating statistics are unavailable.</Card>
    </>
  )
}

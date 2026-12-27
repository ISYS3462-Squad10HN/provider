import { useMutation } from '@tanstack/react-query'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { Alert, Button, Card, PageHeader } from '@/shared/ui'
import {
  loadSampleRatings,
  type ProviderRatingStatistics,
  type RatingStatisticsReply,
} from '../services/ratingStatistics'
import styles from './RatingsScreen.module.css'

const categoryNames = { SERVICE: 'Service', FRIENDLINESS: 'Friendliness', ROOM: 'Room' }
const starGroupNames = { '1_2_STARS': '1–2 stars', '3_STARS': '3 stars', '4_5_STARS': '4–5 stars' }

function RatingCounts({ average, count }: { average: number | null; count: number }) {
  return (
    <p className={styles.score}>
      <strong>{average === null ? 'No ratings' : `${average.toFixed(1)} / 5`}</strong>
      <span>
        {count.toLocaleString('en')} {count === 1 ? 'rating' : 'ratings'}
      </span>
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
      {statistics.subcategories.map(({ category, averageScore, ratingCount, presetOptions }) => (
        <Card key={category}>
          <h2>{categoryNames[category]}</h2>
          <RatingCounts average={averageScore} count={ratingCount} />
          {presetOptions.length ? (
            <ul className={styles.presets}>
              {presetOptions.map((option) => (
                <li key={`${option.starGroup}:${option.optionCode}`}>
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

export function RatingsRequest({
  providerId,
  load,
}: {
  providerId: string
  load: (providerId: string) => Promise<RatingStatisticsReply>
}) {
  const request = useMutation({
    mutationFn: async () => {
      const reply = await load(providerId)
      const statistics =
        reply.status === 'SUCCESS' &&
        reply.providers.find((entry) => entry.providerId === providerId)
      if (!statistics) throw new Error('Ratings unavailable')
      return statistics
    },
    retry: false,
  })
  return (
    <>
      <PageHeader
        title="Ratings"
        actions={
          <Button variant="primary" busy={request.isPending} onClick={() => request.mutate()}>
            {request.isSuccess ? 'Refresh ratings' : 'Request ratings'}
          </Button>
        }
      />
      <div className={styles.content}>
        <Alert>Sample ratings for the development demo.</Alert>
        {request.isIdle ? <Card>Request ratings to see your statistics.</Card> : null}
        {request.isPending ? <p role="status">Requesting ratings…</p> : null}
        {request.isError ? (
          <Alert
            tone="error"
            action={
              <Button variant="secondary" onClick={() => request.mutate()}>
                Try again
              </Button>
            }
          >
            Ratings are temporarily unavailable.
          </Alert>
        ) : null}
        {request.isSuccess ? <Statistics statistics={request.data} /> : null}
      </div>
    </>
  )
}

export function RatingsScreen() {
  const providerId = useSessionStore((session) => session.provider?.id)
  const demo =
    import.meta.env.DEV &&
    import.meta.env.VITE_MOCK_API === 'true' &&
    !import.meta.env.VITE_LIVE_API
  if (demo && providerId) {
    return <RatingsRequest key={providerId} providerId={providerId} load={loadSampleRatings} />
  }
  return (
    <>
      <PageHeader title="Ratings" />
      <Card>Rating statistics are unavailable.</Card>
    </>
  )
}

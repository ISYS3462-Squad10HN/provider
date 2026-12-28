import { useState } from 'react'
import { plural } from '@/shared/format'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { Alert, Button, Card, EmptyState, LoadingText, PageHeader, StarPicture } from '@/shared/ui'
import { useSampleRatings } from '../hooks/useSampleRatings'
import type { ProviderRatingStatistics } from '../services/ratingStatistics'
import styles from './RatingsScreen.module.css'

const categoryNames = { SERVICE: 'Service', FRIENDLINESS: 'Friendliness', ROOM: 'Room' }
const starGroups = [
  ['1_2_STARS', '1–2 stars'],
  ['3_STARS', '3 stars'],
  ['4_5_STARS', '4–5 stars'],
] as const

function RatingCounts({ average, count }: { average: number | null; count: number }) {
  return (
    <p className={styles.score}>
      <strong>{average === null ? 'No ratings' : `${average.toFixed(1)} / 5`}</strong>
      {average === null ? null : <span>{plural(count, 'rating')}</span>}
    </p>
  )
}

function Statistics({ statistics }: { statistics: ProviderRatingStatistics }) {
  if (statistics.overallRatingCount === 0)
    return (
      <EmptyState title="No ratings yet." picture={<StarPicture size={48} />}>
        Ratings appear after guests stay and rate you.
      </EmptyState>
    )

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
          {starGroups.map(([group, label]) => {
            const options = presetOptions.filter((option) => option.starGroup === group)
            if (!options.length) return null
            return (
              <section key={group} className={styles.group}>
                <h3>{label}</h3>
                <ul className={styles.presets}>
                  {options.map((option) => (
                    <li key={option.optionCode}>
                      <strong>{option.label}</strong>
                      <span>
                        {option.percentage}% of guests who gave {label} ({option.selectionCount}{' '}
                        selected)
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )
          })}
        </Card>
      ))}
    </div>
  )
}

function RatingsRequest({ providerId }: { providerId: string }) {
  const [retrying, setRetrying] = useState(false)
  const request = useSampleRatings(providerId)
  const showError = request.isError || retrying
  const fetchRatings = () => {
    if (!request.isFetching) void request.refetch({ cancelRefetch: false })
  }
  const retry = async () => {
    if (retrying || request.isFetching) return
    setRetrying(true)
    try {
      await request.refetch({ cancelRefetch: false })
    } finally {
      setRetrying(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Ratings"
        actions={
          showError ? undefined : (
            <Button variant="primary" busy={request.isFetching} onClick={fetchRatings}>
              {request.data ? 'Refresh ratings' : 'Request ratings'}
            </Button>
          )
        }
      />
      <div className={styles.content}>
        <Alert>Sample ratings for the development demo.</Alert>
        {!request.isFetched && !request.isFetching ? (
          <EmptyState
            title="Request ratings to see your statistics."
            picture={<StarPicture size={48} />}
          />
        ) : null}
        {request.isFetching ? <LoadingText>Requesting ratings…</LoadingText> : null}
        {showError ? (
          <Alert
            tone="error"
            action={
              <Button
                variant="secondary"
                aria-disabled={retrying || undefined}
                aria-busy={retrying || undefined}
                onClick={() => void retry()}
              >
                Try again
              </Button>
            }
          >
            Ratings are temporarily unavailable.
          </Alert>
        ) : null}
        {request.isSuccess && !request.isFetching && !retrying ? (
          <Statistics statistics={request.data} />
        ) : null}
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
    return <RatingsRequest key={providerId} providerId={providerId} />
  }
  return (
    <>
      <PageHeader title="Ratings" />
      <EmptyState title="Ratings aren’t available yet." picture={<StarPicture size={48} />} />
    </>
  )
}

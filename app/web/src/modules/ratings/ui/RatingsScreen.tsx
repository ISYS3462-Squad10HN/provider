import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { LOCALE } from '@/shared/format'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { Button, Card, LoadError, PageHeader } from '@/shared/ui'
import { PartnerComments } from '@/modules/catalogue'
import {
  catalogueService,
  type ProviderRatingStatistics,
} from '@/modules/catalogue/services/catalogueService'
import styles from './RatingsScreen.module.css'

const updatedFormatter = new Intl.DateTimeFormat(LOCALE, {
  dateStyle: 'medium',
  timeStyle: 'short',
})

const categoryNames = { SERVICE: 'Service', FRIENDLINESS: 'Friendliness', ROOM: 'Room' }
const starGroups = [
  ['1_2_STARS', '1–2 stars'],
  ['3_STARS', '3 stars'],
  ['4_5_STARS', '4–5 stars'],
] as const

function RatingCounts({ average, count }: { average?: number | null; count?: number | null }) {
  return (
    <p className={styles.score}>
      <strong>{average == null ? 'No ratings' : `${average.toFixed(1)} / 5`}</strong>
      {count != null && (
        <span>
          {count.toLocaleString('en')} {count === 1 ? 'rating' : 'ratings'}
        </span>
      )}
    </p>
  )
}

function Statistics({ statistics }: { statistics: ProviderRatingStatistics }) {
  if (statistics.overallRatingCount === 0) return <Card>No ratings yet</Card>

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
          {starGroups.map(([group, label]) => {
            const options = presetOptions?.filter((option) => option.starGroup === group)
            if (!options?.length) return null
            return (
              <section key={group} className={styles.group}>
                <h3>{label}</h3>
                <ul className={styles.presets}>
                  {options.map((option) => (
                    <li key={option.optionCode ?? option.label}>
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
  const request = useQuery({
    queryKey: ['ratings', 'own-statistics', providerId],
    enabled: false,
    queryFn: async () => {
      const rows = await catalogueService.ratingStatistics([providerId], providerId)
      const statistics = rows.find((entry) => entry.providerId === providerId)
      if (!statistics) throw new Error('Ratings unavailable')
      return statistics
    },
    retry: false,
  })
  const failed = request.isError || retrying
  const statistics = request.data
  const retry = async () => {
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
          failed ? undefined : (
            <Button
              variant="primary"
              busy={request.isFetching}
              onClick={() => void request.refetch({ cancelRefetch: false })}
            >
              {statistics ? 'Refresh ratings' : 'Load ratings'}
            </Button>
          )
        }
      />
      <div className={styles.content}>
        <p className={styles.scope}>
          Ratings and guest comments for your provider account, across all branches.
        </p>
        {failed ? (
          <LoadError query={{ isFetching: retrying || request.isFetching, refetch: retry }}>
            Ratings are temporarily unavailable.
          </LoadError>
        ) : statistics ? (
          <>
            <p className={styles.scope} role="status">
              Updated{' '}
              <time dateTime={new Date(request.dataUpdatedAt).toISOString()}>
                {updatedFormatter.format(request.dataUpdatedAt)}
              </time>
            </p>
            <Statistics statistics={statistics} />
            <Card>
              <h2>Comments</h2>
              <PartnerComments providerId={providerId} />
            </Card>
          </>
        ) : request.isFetching ? (
          <p role="status">Requesting ratings…</p>
        ) : (
          <Card>Load ratings to see your statistics</Card>
        )}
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

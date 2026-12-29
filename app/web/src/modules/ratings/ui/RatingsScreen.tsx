import { useEffect, useState } from 'react'
import { urls } from '@/shared/config/urls'
import { HttpError, httpClient } from '@/shared/http/httpClient'
import { Card, PageHeader } from '@/shared/ui'

interface PartnerRatings {
  summaries: { partnerSquadCode: string; overallAverage?: number; reviewCount: number }[]
  missingSources: { partnerSquadCode: string }[]
}

type Result = PartnerRatings | 'inactive' | 'unavailable'

export function RatingsScreen() {
  const [result, setResult] = useState<Result>()

  useEffect(() => {
    const controller = new AbortController()
    void httpClient.get<PartnerRatings>(urls.partnerRatings, { signal: controller.signal }).then(
      (data) => { if (!controller.signal.aborted) setResult(data) },
      (error: unknown) => {
        if (!controller.signal.aborted)
          setResult(error instanceof HttpError && error.status === 403 ? 'inactive' : 'unavailable')
      },
    )
    return () => controller.abort()
  }, [])

  return (
    <div>
      <PageHeader title="Ratings" />
      <Card>
        <div aria-live="polite">
          {result === undefined && <p>Loading partner ratings…</p>}
          {result === 'inactive' && <p>An active partner subscription is required.</p>}
          {result === 'unavailable' && <p>Partner ratings are unavailable.</p>}
          {typeof result === 'object' && (
            <>
              {result.summaries.length === 0 && result.missingSources.length === 0 && <p>No reviews yet.</p>}
              {result.summaries.map((summary) => (
                <p key={summary.partnerSquadCode}>
                  Squad {summary.partnerSquadCode}{' · '}
                  {summary.reviewCount === 0
                    ? 'No reviews yet'
                    : `${summary.overallAverage?.toFixed(1)} out of 5 (${summary.reviewCount} reviews)`}
                </p>
              ))}
              {result.missingSources.map(({ partnerSquadCode }) => (
                <p key={partnerSquadCode}>Ratings source unavailable for squad {partnerSquadCode}.</p>
              ))}
            </>
          )}
        </div>
      </Card>
    </div>
  )
}

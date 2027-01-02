import { formatDate } from '@/shared/format'
import { loadFailed } from '@/shared/http/loadError'
import { LoadError, LoadingText, PageLink, StatusMark, type StatusKind } from '@/shared/ui'
import { useMarketToday } from '@/shared/useMarketToday'
import { daysLeft, inRenewalWindow, usePartnerNetwork } from '../hooks/usePartnerNetwork'
import type { PartnerNetwork } from '../services/subscriptionService'
import { endsIn, formatPeriod } from './format'
import styles from './PartnerNetworkSummary.module.css'

/** The status words of W-10's plan card, for one line elsewhere (the same word everywhere, DESIGN.md §10). */
function statusOf(
  data: PartnerNetwork,
  today: string,
): { kind: StatusKind; words: string; when?: string } {
  if (data.status === 'PROCESSING') return { kind: 'clock', words: 'Confirming your payment' }
  if (data.active && data.endsAt) {
    const days = daysLeft(data, today) ?? 0
    return inRenewalWindow(data, today)
      ? { kind: 'waiting', words: `Active, ${endsIn(days)}` }
      : { kind: 'done', words: 'Active' }
  }
  if (data.status === 'EXPIRED' && data.endsAt)
    return { kind: 'ended', words: 'Ended', when: formatDate(data.endsAt) }
  return { kind: 'none', words: 'Not subscribed' }
}

/**
 * Partner network status and active period, with a link to W-10. PP-PMS-S01 asks for both "on the profile page".
 */
export function PartnerNetworkSummary() {
  const today = useMarketToday()
  const partner = usePartnerNetwork()

  if (loadFailed(partner))
    return <LoadError query={partner}>Couldn’t load your Partner network status.</LoadError>

  if (!partner.data) return <LoadingText>Loading Partner network…</LoadingText>

  const data = partner.data
  const status = statusOf(data, today)
  return (
    <div className={styles.summary}>
      <p className={styles.status}>
        <StatusMark kind={status.kind} />
        <span>
          {status.words}
          {status.when ? <span className={styles.when}> {status.when}</span> : null}
        </span>
      </p>
      {data.active && data.startedAt && data.endsAt ? (
        <p>
          Active period <b className={styles.period}>{formatPeriod(data.startedAt, data.endsAt)}</b>
        </p>
      ) : null}
      <p className={styles.muted}>
        {data.active
          ? 'Your rooms also show on our partner booking sites.'
          : 'Show your rooms on our partner booking sites too, so more travellers can book them.'}
      </p>
      <PageLink to="/subscription" className={styles.link}>
        {data.active || data.status === 'PROCESSING'
          ? 'Manage Partner network'
          : 'See Partner network'}
      </PageLink>
    </div>
  )
}

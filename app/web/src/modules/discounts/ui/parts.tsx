import { formatDate } from '@/shared/format'
import { StatusMark } from '@/shared/ui'
import type { PackageStatus } from '../services/discountService'
import styles from './parts.module.css'

/** "−10%" on a gold tile: the discount is a Premium thing, so it takes the Premium gold. Grey once ended. */
export function DiscountTile({
  percentage,
  status,
  large = false,
}: {
  percentage: number
  status: PackageStatus
  large?: boolean
}) {
  return (
    <span
      className={[styles.tile, status === 'ENDED' && styles.ended, large && styles.large]
        .filter(Boolean)
        .join(' ')}
      aria-hidden="true"
    >
      −{percentage}%
    </span>
  )
}

/** Status as word + mark (DESIGN.md §16): green tick while active, grey "ended" mark with the date once ended. */
export function StatusWord({
  status,
  endedAt = null,
}: {
  status: PackageStatus
  endedAt?: string | null
}) {
  const active = status === 'ACTIVE'
  return (
    <span className={styles.status}>
      <StatusMark kind={active ? 'done' : 'ended'} />
      {active ? 'Active' : 'Ended'}
      {/* The date in grey: with the narrow space, "Ended 7 May" ran together in one colour (Minh, 13 Dec). */}
      {!active && endedAt ? <span className={styles.when}>{formatDate(endedAt)}</span> : null}
    </span>
  )
}

import { formatDate } from '@/shared/format'
import { StatusMark } from '@/shared/ui'
import type { PackageStatus } from '../services/discountService'
import styles from './parts.module.css'

/** "−10%" on a gold tile: the discount is a Premium thing, so it takes the Premium gold. Without gold before
 * it starts and once it ended. */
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
      className={[styles.tile, status !== 'ACTIVE' && styles.notRunning, large && styles.large]
        .filter(Boolean)
        .join(' ')}
      aria-hidden="true"
    >
      −{percentage}%
    </span>
  )
}

const statusWords = {
  ACTIVE: { kind: 'done', word: 'Active' },
  SCHEDULED: { kind: 'clock', word: 'Scheduled' },
  ENDED: { kind: 'ended', word: 'Ended' },
} as const

/**
 * Status as word + mark (DESIGN.md §16): green tick while active, grey clock before the first day, grey "ended" mark
 * with the date once ended.
 */
export function StatusWord({
  status,
  endedAt = null,
}: {
  status: PackageStatus
  endedAt?: string | null
}) {
  const { kind, word } = statusWords[status]
  return (
    <span className={styles.status}>
      <StatusMark kind={kind} />
      {word}
      {/* The date in grey: with the narrow space, "Ended 7 May" ran together in one colour (Minh, 13 Dec). */}
      {status === 'ENDED' && endedAt ? (
        <span className={styles.when}>{formatDate(endedAt)}</span>
      ) : null}
    </span>
  )
}

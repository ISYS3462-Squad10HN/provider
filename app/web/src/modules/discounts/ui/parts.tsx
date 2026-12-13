import { formatDate } from '@/shared/format'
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

/** Status as word + icon (DESIGN.md §16): a green tick while active, a grey bar once ended (with the date). */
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
      <svg
        className={active ? styles.activeIcon : styles.endedIcon}
        viewBox="0 0 16 16"
        width="16"
        height="16"
        aria-hidden="true"
      >
        <circle cx="8" cy="8" r="8" />
        <path d={active ? 'm4.8 8.3 2.1 2.1 4.3-4.6' : 'M5 8h6'} />
      </svg>
      {active ? 'Active' : endedAt ? `Ended ${formatDate(endedAt)}` : 'Ended'}
    </span>
  )
}

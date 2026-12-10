import styles from './BrandLockup.module.css'
import { NorenMark } from './NorenMark'

interface BrandLockupProps {
  size?: 'small' | 'large'
}

/** The name as it appears everywhere: noren mark, "roomscanner", a hairline, then "Providers". */
export function BrandLockup({ size = 'small' }: BrandLockupProps) {
  return (
    <span className={[styles.lockup, size === 'large' && styles.large].filter(Boolean).join(' ')}>
      <NorenMark size={size === 'large' ? 36 : 30} />
      <span className={styles.name}>roomscanner</span>
      <span className={styles.sub}>Providers</span>
    </span>
  )
}

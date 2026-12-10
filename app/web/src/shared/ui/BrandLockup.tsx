import { Seal } from './Seal'
import styles from './BrandLockup.module.css'

interface BrandLockupProps {
  size?: 'small' | 'large'
}

/** The product name as it appears everywhere: the RS seal, "RoomScanner", then "Provider Portal". */
export function BrandLockup({ size = 'small' }: BrandLockupProps) {
  return (
    <span className={[styles.lockup, size === 'large' && styles.large].filter(Boolean).join(' ')}>
      <Seal size={size === 'large' ? 44 : 36} />
      <span className={styles.words}>
        <span className={styles.name}>RoomScanner</span>
        <span className={styles.sub}>Provider Portal</span>
      </span>
    </span>
  )
}

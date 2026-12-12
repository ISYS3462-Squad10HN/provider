import styles from './BrandLockup.module.css'
import { NorenMark } from './NorenMark'
import { ProvidersWord } from './ProvidersWord'

interface BrandLockupProps {
  size?: 'small' | 'large'
}

/**
 * The name as it appears everywhere: the noren mark and "roomscanner" on one line, with "Providers"
 * under them at the right end.
 */
export function BrandLockup({ size = 'small' }: BrandLockupProps) {
  return (
    <span className={[styles.lockup, size === 'large' && styles.large].filter(Boolean).join(' ')}>
      <span className={styles.logo}>
        <NorenMark size={size === 'large' ? 22 : 19} />
        <span className={styles.name}>roomscanner</span>
      </span>
      <ProvidersWord className={styles.sub} />
    </span>
  )
}

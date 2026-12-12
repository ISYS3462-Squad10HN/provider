import styles from './BrandLockup.module.css'
import { NorenMark } from './NorenMark'
import { ProvidersWord } from './ProvidersWord'

interface BrandLockupProps {
  size?: 'small' | 'large'
  /** colour on white (default); mono in one ink; reversed on dark backgrounds (DESIGN.md §8.13). */
  tone?: 'colour' | 'mono' | 'reversed'
}

/**
 * The name as it appears everywhere: the noren mark and "roomscanner" on one line, with "Providers"
 * under them at the right end.
 */
export function BrandLockup({ size = 'small', tone = 'colour' }: BrandLockupProps) {
  return (
    <span
      className={[
        styles.lockup,
        size === 'large' && styles.large,
        tone !== 'colour' && styles[tone],
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <span className={styles.logo}>
        <NorenMark size={size === 'large' ? 22 : 19} tone={tone} />
        <span className={styles.name}>roomscanner</span>
      </span>
      <ProvidersWord className={styles.sub} />
    </span>
  )
}

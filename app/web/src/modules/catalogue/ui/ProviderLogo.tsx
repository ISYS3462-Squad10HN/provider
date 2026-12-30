import { initials } from '@/shared/format'
import { ImageWithFallback } from '@/shared/ui'
import styles from './ProviderLogo.module.css'

interface ProviderLogoProps {
  name: string
  logoUrl?: string | null
  /** 56px in W-12's results, 72px beside W-13's title. */
  size?: 'small' | 'large'
}

/** Another provider's logo, shown whole on white; its initials on indigo when it has none. Decorative. */
export function ProviderLogo({ name, logoUrl, size = 'small' }: ProviderLogoProps) {
  const letters = <span className={styles.initials}>{initials(name)}</span>
  return (
    <span className={`${styles.tile} ${styles[size]}`} aria-hidden="true">
      {logoUrl ? <ImageWithFallback src={logoUrl} alt="" fallback={letters} /> : letters}
    </span>
  )
}

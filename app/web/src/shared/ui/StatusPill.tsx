import type { ReactNode } from 'react'
import styles from './StatusPill.module.css'

export type StatusTone = 'success' | 'warning' | 'info' | 'error' | 'neutral'

interface StatusPillProps {
  tone: StatusTone
  children: ReactNode
}

/** A status word with a coloured dot. The word carries the meaning; the colour only supports it. */
export function StatusPill({ tone, children }: StatusPillProps) {
  return (
    <span className={`${styles.pill} ${styles[tone]}`}>
      <span className={styles.mark} aria-hidden="true" />
      {children}
    </span>
  )
}

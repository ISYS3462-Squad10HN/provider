import type { ReactNode } from 'react'
import styles from './LoadingText.module.css'

/** One grey line while data loads ("Loading booking…"); the same everywhere, read out by screen readers. */
export function LoadingText({ children }: { children: ReactNode }) {
  return (
    <p className={styles.loading} role="status">
      {children}
    </p>
  )
}

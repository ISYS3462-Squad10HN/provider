import type { ReactNode } from 'react'
import styles from './EmptyState.module.css'

interface EmptyStateProps {
  /** A 48px picture from `pictures.tsx`. */
  picture: ReactNode
  title: string
  children?: ReactNode
  /** The one action that fills the empty space, e.g. "Add branch". */
  action?: ReactNode
}

/** Where a list would be: picture, one line on what goes here, and the action that adds it. */
export function EmptyState({ picture, title, children, action }: EmptyStateProps) {
  return (
    <div className={styles.empty}>
      {picture}
      <p className={styles.title}>{title}</p>
      {children ? <p className={styles.text}>{children}</p> : null}
      {action ? <div className={styles.action}>{action}</div> : null}
    </div>
  )
}

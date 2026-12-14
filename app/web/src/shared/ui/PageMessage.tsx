import type { ReactNode } from 'react'
import styles from './PageMessage.module.css'

interface PageMessageProps {
  /** A 64px picture from `pictures.tsx`. */
  picture: ReactNode
  title: string
  children?: ReactNode
  /**
   * One button or link, coloured by tone (DESIGN.md §6.3): good news or a next step is indigo, something that
   * went wrong or didn't happen is black.
   */
  action?: ReactNode
}

/** A whole page that says one thing: payment result, email sent, page not found, signed out. */
export function PageMessage({ picture, title, children, action }: PageMessageProps) {
  return (
    <div className={styles.message}>
      {picture}
      <h1 className={styles.title}>{title}</h1>
      {children ? <div className={styles.text}>{children}</div> : null}
      {action ? <div className={styles.action}>{action}</div> : null}
    </div>
  )
}

import type { ReactNode } from 'react'
import styles from './PageMessage.module.css'
import { usePageTitle } from './usePageTitle'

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
  /** 2 when the message sits inside a page that already has its own title (e.g. a list that can't load). */
  level?: 1 | 2
}

/** A whole page that says one thing: payment result, email sent, page not found, signed out. */
export function PageMessage({ picture, title, children, action, level = 1 }: PageMessageProps) {
  usePageTitle(level === 1 ? title : undefined)
  const Heading = level === 1 ? 'h1' : 'h2'
  return (
    <div className={styles.message}>
      {picture}
      <Heading className={styles.title}>{title}</Heading>
      {children ? <div className={styles.text}>{children}</div> : null}
      {action ? <div className={styles.action}>{action}</div> : null}
    </div>
  )
}

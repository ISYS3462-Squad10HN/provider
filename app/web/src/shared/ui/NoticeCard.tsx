import type { ReactNode } from 'react'
import styles from './NoticeCard.module.css'

interface NoticeCardProps {
  title: string
  children?: ReactNode
  /** A link or button that does the thing, e.g. "Renew". */
  action?: ReactNode
  /** warning: for things with a deadline (status role; the plain icon shows "!"). The text stays grey. */
  tone?: 'info' | 'warning'
  /** A small picture (see pictures.tsx) in place of the plain icon. */
  picture?: ReactNode
}

/** A to-do card for the notice band under the top bar (getting started, renewal). */
export function NoticeCard({ title, children, action, tone = 'info', picture }: NoticeCardProps) {
  return (
    <div
      className={`${styles.card} ${styles[tone]}`}
      role={tone === 'warning' ? 'status' : undefined}
    >
      {picture ? (
        <span className={styles.picture}>{picture}</span>
      ) : (
        <span className={styles.icon} aria-hidden="true">
          {tone === 'warning' ? '!' : 'i'}
        </span>
      )}
      <div className={styles.text}>
        <b>{title}</b>
        {children ? <span>{children}</span> : null}
      </div>
      {action ? <div className={styles.action}>{action}</div> : null}
    </div>
  )
}

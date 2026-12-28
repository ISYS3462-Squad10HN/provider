import type { ReactNode } from 'react'
import styles from './PageHeader.module.css'
import { usePageTitle } from './usePageTitle'

interface PageHeaderProps {
  title: string
  /** One line under the title, e.g. a branch's address. */
  description?: ReactNode
  /** Breadcrumb or back link above the title. */
  above?: ReactNode
  /** Buttons on the right of the title. */
  actions?: ReactNode
  /** Filters under the title, e.g. the booking status pills. */
  children?: ReactNode
}

/** Top of every page: title, optional trail above, actions on the right, filters below. */
export function PageHeader({ title, description, above, actions, children }: PageHeaderProps) {
  usePageTitle(title)
  return (
    <header className={styles.header}>
      <div className={styles.titleRow}>
        <div className={styles.titleBlock}>
          {above ? <div className={styles.above}>{above}</div> : null}
          <h1>{title}</h1>
          {description ? <div className={styles.description}>{description}</div> : null}
        </div>
        {actions ? <div className={styles.actions}>{actions}</div> : null}
      </div>
      {children}
    </header>
  )
}

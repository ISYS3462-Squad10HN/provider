import type { ReactNode } from 'react'
import { Link, type LinkProps } from 'react-router'
import { ChevronRightIcon } from './icons'
import styles from './PageLink.module.css'

/**
 * A link whose words are the action and that goes to another page in the app ("Manage Partner network ›"):
 * semi-bold indigo with a chevron (round 26 5A). Links that leave the app keep the new-tab icon instead.
 */
export function PageLink({ children, className, ...rest }: LinkProps & { children: ReactNode }) {
  return (
    <Link className={[styles.link, 'tap-area', className].filter(Boolean).join(' ')} {...rest}>
      <span className={styles.words}>{children}</span>
      <ChevronRightIcon />
    </Link>
  )
}

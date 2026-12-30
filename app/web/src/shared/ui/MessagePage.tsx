import type { ReactNode } from 'react'
import { BrandLockup } from './BrandLockup'
import { PageMessage } from './PageMessage'
import styles from './MessagePage.module.css'

interface MessagePageProps {
  picture: ReactNode
  title: string
  children?: ReactNode
  action?: ReactNode
  focusTitle?: boolean
}

/** A full-page message outside the signed-in layout: page not found, signed out, a sign-in link that no longer works. */
export function MessagePage(props: MessagePageProps) {
  return (
    <main className={styles.page}>
      <BrandLockup size="large" />
      <PageMessage {...props} />
    </main>
  )
}

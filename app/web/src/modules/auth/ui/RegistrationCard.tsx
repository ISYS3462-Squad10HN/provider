import { useEffect, useRef, type ReactNode } from 'react'
import { BrandLockup, usePageTitle } from '@/shared/ui'
import styles from './SignInForm.module.css'

export function RegistrationCard({ title, children }: { title: string; children: ReactNode }) {
  usePageTitle(title)
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    heading.current?.focus()
  }, [title])

  return (
    <main className={styles.page}>
      <section className={styles.card} aria-labelledby="registration-title">
        <BrandLockup size="large" />
        <div className={styles.intro}>
          <h1 ref={heading} id="registration-title" tabIndex={-1}>
            {title}
          </h1>
        </div>
        {children}
      </section>
    </main>
  )
}

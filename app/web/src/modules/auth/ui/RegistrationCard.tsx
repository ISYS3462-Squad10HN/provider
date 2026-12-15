import { useEffect, useRef, type ReactNode } from 'react'
import { Link } from 'react-router'
import { BrandLockup } from '@/shared/ui'
import styles from './SignInForm.module.css'

export function RegistrationCard({ title, children }: { title: string; children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    heading.current?.focus()
  }, [title])

  return (
    <div className={styles.page}>
      <section className={styles.card} aria-labelledby="registration-title">
        <BrandLockup size="large" />
        <div className={styles.intro}>
          <h1 ref={heading} id="registration-title" tabIndex={-1}>
            {title}
          </h1>
        </div>
        {children}
      </section>
    </div>
  )
}

export function RegistrationUnavailable() {
  return (
    <RegistrationCard title="Local registration is unavailable">
      <p>Existing providers can still sign in.</p>
      <Link to="/sign-in">Back to sign in</Link>
    </RegistrationCard>
  )
}

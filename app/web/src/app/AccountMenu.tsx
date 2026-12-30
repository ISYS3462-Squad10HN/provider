import { useEffect, useId, useRef, useState } from 'react'
import { NavLink } from 'react-router'
import { initials } from '@/shared/format'
import { ImageWithFallback } from '@/shared/ui'
import styles from './AccountMenu.module.css'
import { accountItems } from './navigation'
import { NavIcon } from './NavIcon'

interface AccountMenuProps {
  company: string
  email: string
  /** The provider's logo; the circle shows initials when there is none. */
  logoUrl?: string | null
  onSignOut: () => Promise<void>
}

/** Logo (or initials) button in the top bar; opens company, email, Profile, Partner network and Sign out. */
export function AccountMenu({ company, email, logoUrl, onSignOut }: AccountMenuProps) {
  const [open, setOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuId = useId()

  useEffect(() => {
    if (!open) return
    const onDown = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        buttonRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={ref} className={styles.wrap}>
      <button
        ref={buttonRef}
        type="button"
        className={styles.avatar}
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={`Account: ${company}`}
        onClick={() => setOpen((o) => !o)}
      >
        {logoUrl ? (
          <ImageWithFallback src={logoUrl} alt="" fallback={initials(company)} />
        ) : (
          initials(company)
        )}
      </button>
      {open ? (
        <div id={menuId} className={styles.menu}>
          <div className={styles.who}>
            <b>{company}</b>
            <span>{email}</span>
          </div>
          <nav aria-label="Account">
            {accountItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={styles.item}
                onClick={() => setOpen(false)}
              >
                {item.icon ? <NavIcon name={item.icon} size={20} /> : null}
                {item.label}
              </NavLink>
            ))}
          </nav>
          <button
            type="button"
            className={`${styles.item} ${styles.signOut}`}
            aria-disabled={signingOut}
            onClick={() => {
              if (signingOut) return
              setSigningOut(true)
              void onSignOut()
            }}
          >
            <NavIcon name="signOut" size={20} />
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      ) : null}
    </div>
  )
}

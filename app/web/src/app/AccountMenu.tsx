import { useEffect, useId, useRef, useState } from 'react'
import { NavLink } from 'react-router'
import styles from './AccountMenu.module.css'
import { accountItems } from './navigation'
import { NavIcon } from './NavIcon'

interface AccountMenuProps {
  company: string
  email: string
  onSignOut: () => void
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter((word) => /^[\p{L}\p{N}]/u.test(word))
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join('')
}

/** Initials button in the top bar; opens company, email, Profile, Partner network and Sign out. */
export function AccountMenu({ company, email, onSignOut }: AccountMenuProps) {
  const [open, setOpen] = useState(false)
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
        {initials(company)}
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
          <button type="button" className={`${styles.item} ${styles.signOut}`} onClick={onSignOut}>
            <NavIcon name="signOut" size={20} />
            Sign out
          </button>
        </div>
      ) : null}
    </div>
  )
}

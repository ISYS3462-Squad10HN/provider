import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { useSignOut } from '@/modules/auth'
import { usePendingCount } from '@/modules/bookings'
import { useProfileLogo } from '@/modules/profile'
import { useRenewalDaysLeft } from '@/modules/subscription'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { BrandLockup, IconButton } from '@/shared/ui'
import { AccountMenu } from './AccountMenu'
import styles from './AppShell.module.css'
import { NavIcon } from './NavIcon'
import { navItems } from './navigation'
import { useStartAtTop } from './useStartAtTop'

export function AppShell() {
  const [menuOpen, setMenuOpen] = useState(false)
  const provider = useSessionStore((s) => s.provider)
  const signOut = useSignOut()
  const pending = usePendingCount()
  const renewalDays = useRenewalDaysLeft()
  const [dismissedDay, setDismissedDay] = useState<number | null>(null)
  const logoUrl = useProfileLogo()
  const { pathname } = useLocation()
  const [lastPath, setLastPath] = useState(pathname)
  useStartAtTop()

  // Close the phone menu after moving to another page.
  if (pathname !== lastPath) {
    setLastPath(pathname)
    setMenuOpen(false)
  }

  const links = navItems.map((item) => (
    <NavLink
      key={item.to}
      to={item.to}
      className={({ isActive }) =>
        [styles.link, isActive && styles.active].filter(Boolean).join(' ')
      }
    >
      {item.icon ? <NavIcon name={item.icon} /> : null}
      <span className={styles.label}>{item.label}</span>
      {item.showsPending && pending ? (
        <span className={styles.count}>
          {pending > 99 ? '99+' : pending}
          <span className="sr-only"> waiting</span>
        </span>
      ) : null}
    </NavLink>
  ))

  return (
    <div className={styles.shell}>
      <a className={styles.skipLink} href="#main">
        Skip to content
      </a>

      <header className={styles.bar}>
        <button
          type="button"
          className={styles.menuToggle}
          aria-expanded={menuOpen}
          aria-controls="main-nav-phone"
          onClick={() => setMenuOpen((open) => !open)}
        >
          <span className="sr-only">Menu</span>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path
              d={menuOpen ? 'M6 6l12 12M18 6L6 18' : 'M4 7h16M4 12h16M4 17h16'}
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </svg>
        </button>

        <Link
          to="/bookings"
          className={`${styles.brand} tap-area`}
          aria-label="RoomScanner Provider Portal, Bookings"
        >
          <BrandLockup />
        </Link>

        <nav aria-label="Main" className={styles.nav}>
          {links}
        </nav>

        <AccountMenu
          company={provider?.companyName ?? ''}
          email={provider?.email ?? ''}
          logoUrl={logoUrl}
          onSignOut={signOut}
        />

        {menuOpen ? (
          <nav id="main-nav-phone" aria-label="Main" className={styles.phoneNav}>
            {links}
          </nav>
        ) : null}
      </header>

      {renewalDays !== null &&
      dismissedDay !== renewalDays &&
      !pathname.startsWith('/subscription') ? (
        <aside className={styles.renewal} aria-label="Partner network renewal">
          <p role="status">
            {renewalDays === 0
              ? 'Partner network ends today'
              : `Partner network ends in ${renewalDays} ${renewalDays === 1 ? 'day' : 'days'}`}
          </p>
          <Link className="tap-area" to="/subscription">
            Renew
          </Link>
          <IconButton
            icon="close"
            label="Dismiss renewal reminder"
            onClick={() => setDismissedDay(renewalDays)}
          />
        </aside>
      ) : null}

      <main id="main" className={styles.main} tabIndex={-1}>
        <Outlet />
      </main>
    </div>
  )
}

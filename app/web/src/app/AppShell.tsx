import { useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { useSignOut } from '@/modules/auth'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { Button } from '@/shared/ui'
import { navItems } from './navigation'

export function AppShell() {
  const [menuOpen, setMenuOpen] = useState(false)
  const provider = useSessionStore((s) => s.provider)
  const signOut = useSignOut()
  const { pathname } = useLocation()
  const [lastPath, setLastPath] = useState(pathname)

  // Close the mobile menu after moving to another page.
  if (pathname !== lastPath) {
    setLastPath(pathname)
    setMenuOpen(false)
  }

  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="shell__header">
        <button
          type="button"
          className="shell__menu-toggle"
          aria-expanded={menuOpen}
          aria-controls="main-nav"
          onClick={() => setMenuOpen((open) => !open)}
        >
          <span className="sr-only">Menu</span>
          <span aria-hidden="true">☰</span>
        </button>
        <span className="shell__brand">
          <span className="shell__brand-long">RoomScanner · </span>Provider Portal
        </span>
        <div className="shell__account">
          {provider ? <span className="shell__company">{provider.companyName}</span> : null}
          <Button variant="ghost" onClick={signOut}>
            Sign out
          </Button>
        </div>
      </header>

      <nav id="main-nav" className={`shell__nav${menuOpen ? ' is-open' : ''}`} aria-label="Main">
        <ul>
          {navItems.map((item) => (
            <li key={item.to}>
              <NavLink to={item.to}>{item.label}</NavLink>
            </li>
          ))}
        </ul>
      </nav>

      <main id="main" className="shell__main" tabIndex={-1}>
        <Outlet />
      </main>
    </div>
  )
}

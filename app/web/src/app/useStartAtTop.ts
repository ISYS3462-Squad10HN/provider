import { useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router'

/** Lists that open an item in a panel beside them: opening or closing the panel is still the same page. */
const PANEL_PAGES = /^\/(bookings|discounts)(?=\/|$)/

/**
 * A page opened from a link starts at its top; without this it keeps how far the last page was scrolled.
 * Back and Forward are left to the browser, which returns to where that page was.
 */
export function useStartAtTop() {
  const { pathname } = useLocation()
  const navigationType = useNavigationType()
  const page = PANEL_PAGES.exec(pathname)?.[0] ?? pathname
  const lastPage = useRef(page)

  useLayoutEffect(() => {
    if (lastPage.current === page) return
    lastPage.current = page
    if (navigationType !== 'POP') window.scrollTo(0, 0)
  }, [page, navigationType])
}

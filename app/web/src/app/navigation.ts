import type { NavIconName } from './NavIcon'

export interface NavItem {
  to: string
  label: string
  icon?: NavIconName
  /** Shows the number of bookings waiting for a decision. */
  showsPending?: boolean
}

// Top bar, ordered by how often a receptionist uses them.
export const navItems: NavItem[] = [
  { to: '/bookings', label: 'Bookings', icon: 'bookings', showsPending: true },
  { to: '/branches', label: 'Branches and rooms', icon: 'rooms' },
  { to: '/room-search', label: 'Room search', icon: 'search' },
  { to: '/discounts', label: 'Discounts', icon: 'discounts' },
  { to: '/ratings', label: 'Ratings', icon: 'ratings' },
]

// Less frequent: in the account menu.
export const accountItems: NavItem[] = [
  { to: '/profile', label: 'Profile', icon: 'profile' },
  { to: '/subscription', label: 'Partner network', icon: 'partner' },
]

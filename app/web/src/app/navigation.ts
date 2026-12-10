export interface NavItem {
  to: string
  label: string
}

// Ordered by how often a receptionist uses them.
export const navItems: NavItem[] = [
  { to: '/bookings', label: 'Bookings' },
  { to: '/catalogue', label: 'Branches & rooms' },
  { to: '/discounts', label: 'Discounts' },
  { to: '/ratings', label: 'Ratings' },
  { to: '/profile', label: 'Profile' },
  { to: '/subscription', label: 'PMS subscription' },
]

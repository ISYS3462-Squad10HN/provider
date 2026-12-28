export type NavIconName =
  'bookings' | 'rooms' | 'search' | 'discounts' | 'ratings' | 'profile' | 'partner' | 'signOut'

const paths: Record<NavIconName, string> = {
  bookings:
    'M5 5h14a1.5 1.5 0 0 1 1.5 1.5v12A1.5 1.5 0 0 1 19 20H5a1.5 1.5 0 0 1-1.5-1.5v-12A1.5 1.5 0 0 1 5 5ZM3.5 10h17M8 3v4M16 3v4M9 14.5l2 2 4-4',
  rooms:
    'M3 18v-6.5A2.5 2.5 0 0 1 5.5 9h13a2.5 2.5 0 0 1 2.5 2.5V18M3 15h18M5 9V6.5A1.5 1.5 0 0 1 6.5 5h11A1.5 1.5 0 0 1 19 6.5V9M3 18v2M21 18v2',
  search: 'M10.5 4.5a6 6 0 1 1 0 12 6 6 0 0 1 0-12ZM15 15l5 5',
  discounts:
    'M3 12V4.5A1.5 1.5 0 0 1 4.5 3H12l9 9-9 9ZM8 6.7a1.3 1.3 0 1 1 0 2.6 1.3 1.3 0 0 1 0-2.6Z',
  ratings: 'm12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9Z',
  // Account menu: a person (Profile), the globe of partner booking sites (as in W-04's facts), a door out.
  profile: 'M12 4a3.75 3.75 0 1 1 0 7.5A3.75 3.75 0 0 1 12 4ZM4.5 20a7.5 7.5 0 0 1 15 0',
  partner:
    'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18ZM3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18',
  // The door only; the arrow is drawn on its own so it can step out on hover (round 27 1B).
  signOut: 'M14 4h4.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H14',
}

/** Line icon beside a top-bar tab (22px) or an account menu item (20px). */
export function NavIcon({ name, size = 22 }: { name: NavIconName; size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
      {name === 'signOut' ? <path data-part="arrow" d="M10 8l-4 4 4 4M6 12h10" /> : null}
    </svg>
  )
}

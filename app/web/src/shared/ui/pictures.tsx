/*
 * Small pictures for notices and empty states: neutral with one dark-gold accent (`--pic-*`, never indigo),
 * 48px square. Decorative: the text next to them says the same thing.
 */

/** A calendar page with a clock: for dates and deadlines (renewal, expiry). */
export function CalendarPicture() {
  return (
    <svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true">
      <rect
        x="6"
        y="10"
        width="36"
        height="32"
        rx="7"
        fill="var(--pic-paper)"
        stroke="var(--pic-edge)"
      />
      <rect x="6" y="10" width="36" height="10" rx="5" fill="var(--pic-strip)" />
      <rect x="14" y="6" width="4" height="9" rx="2" fill="var(--pic-dark)" />
      <rect x="30" y="6" width="4" height="9" rx="2" fill="var(--pic-dark)" />
      <rect x="12" y="25" width="5" height="4" rx="1" fill="var(--pic-square)" />
      <rect x="19" y="25" width="5" height="4" rx="1" fill="var(--pic-square)" />
      <rect x="12" y="32" width="5" height="4" rx="1" fill="var(--pic-square)" />
      <circle cx="32" cy="32" r="7" fill="var(--pic-dark)" />
      <path
        d="M32 28v4.5l2.5 1.5"
        stroke="var(--pic-paper)"
        strokeWidth="1.8"
        fill="none"
        strokeLinecap="round"
      />
    </svg>
  )
}

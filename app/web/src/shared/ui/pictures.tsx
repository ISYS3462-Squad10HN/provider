/*
 * Small pictures for notices and empty states: neutral with one gold accent (`--pic-*`, never indigo),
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

/** A building with a gold door: for branches (W-03 empty). */
export function BuildingPicture() {
  return (
    <svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true">
      <rect
        x="10"
        y="8"
        width="28"
        height="34"
        rx="3"
        fill="var(--pic-paper)"
        stroke="var(--pic-edge)"
      />
      {[13, 22].map((y) =>
        [15, 22, 29].map((x) => (
          <rect
            key={`${x}-${y}`}
            x={x}
            y={y}
            width="5"
            height="5"
            rx="1"
            fill="var(--pic-square)"
          />
        )),
      )}
      <rect x="20" y="31" width="9" height="11" rx="1.5" fill="var(--pic-strip)" />
      <rect x="6" y="40" width="36" height="3" rx="1.5" fill="var(--pic-dark)" />
    </svg>
  )
}

/** A bed with a gold pillow: for rooms (W-04 empty). */
export function BedPicture() {
  return (
    <svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true">
      <rect x="6" y="14" width="4" height="26" rx="2" fill="var(--pic-dark)" />
      <rect x="38" y="24" width="4" height="16" rx="2" fill="var(--pic-dark)" />
      <rect
        x="8"
        y="27"
        width="32"
        height="9"
        rx="3"
        fill="var(--pic-paper)"
        stroke="var(--pic-edge)"
      />
      <rect x="11" y="20" width="11" height="7" rx="3" fill="var(--pic-strip)" />
      <rect x="22" y="23" width="17" height="5" rx="2.5" fill="var(--pic-square)" />
    </svg>
  )
}

/** An archive box with a gold label: for archived rooms (W-06 empty). */
export function ArchiveBoxPicture() {
  return (
    <svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true">
      <rect
        x="9"
        y="18"
        width="30"
        height="22"
        rx="3"
        fill="var(--pic-paper)"
        stroke="var(--pic-edge)"
      />
      <rect
        x="6"
        y="11"
        width="36"
        height="8"
        rx="3"
        fill="var(--pic-square)"
        stroke="var(--pic-edge)"
      />
      <rect x="19" y="24" width="10" height="5" rx="1.5" fill="var(--pic-strip)" />
    </svg>
  )
}

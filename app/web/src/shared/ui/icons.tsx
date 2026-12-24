import type { ReactNode } from 'react'

/*
 * Small line icons used inside buttons and links (18px, stroke 1.7, round caps; DESIGN.md §6.1).
 * Decorative: the word next to them says the same.
 */
function Line({ children, size = 18 }: { children: ReactNode; size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

/** Archive box: archiving keeps the record (a trash can would say "deleted"). */
export function ArchiveIcon() {
  return (
    <Line>
      <rect x="3" y="4" width="18" height="5" rx="1.5" />
      <path d="M5 9v10a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19V9M10 13h4" />
    </Line>
  )
}

/** Map pin: an address. */
export function PinIcon() {
  return (
    <Line size={16}>
      <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </Line>
  )
}

/** Coin with a yen/won sign: the currency prices are in. */
export function CoinIcon() {
  return (
    <Line size={16}>
      <circle cx="12" cy="12" r="9" />
      <path d="M8.5 7.5 12 12l3.5-4.5M12 12v5M9 12.5h6M9 15h6" />
    </Line>
  )
}

/** Globe: partner booking sites. */
export function GlobeIcon() {
  return (
    <Line size={16}>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
    </Line>
  )
}

/** Pencil: change details. */
export function PencilIcon() {
  return (
    <Line>
      <path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" />
    </Line>
  )
}

export function PlusIcon() {
  return (
    <Line>
      <path d="M12 5v14M5 12h14" />
    </Line>
  )
}

/** Tick: an item in a list of what something gives you. */
export function CheckIcon() {
  return (
    <Line size={16}>
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </Line>
  )
}

/** Arrow out of a box: the link opens in a new tab (e.g. a payment receipt). */
export function ExternalIcon() {
  return (
    <Line size={14}>
      <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
    </Line>
  )
}

/** Arrow up into a tray: pick a file from the computer (the Upload button type, round 26 4B). */
export function UploadIcon() {
  return (
    <Line>
      <path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M5 15v3.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V15" />
    </Line>
  )
}

/** Cross: take away something picked (a logo, a photo); not for records, which are archived. */
export function RemoveIcon() {
  return (
    <Line>
      <path d="M6 6l12 12M18 6 6 18" />
    </Line>
  )
}

/** Chevron: the link goes to another page in the app (round 26 5A); leaving the app uses ExternalIcon. */
export function ChevronRightIcon() {
  return (
    <Line size={16}>
      <path d="m9 6 6 6-6 6" />
    </Line>
  )
}

/** Magnifier: runs a search. */
export function SearchIcon() {
  return (
    <Line>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4.5 4.5" />
    </Line>
  )
}

/** Two sliders: filters. */
export function FiltersIcon() {
  return (
    <Line>
      <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="10" cy="17" r="2" />
    </Line>
  )
}

/** Bed: a room's bed setup. */
export function BedIcon() {
  return (
    <Line size={16}>
      <path d="M3 18v-6.5A2.5 2.5 0 0 1 5.5 9h13a2.5 2.5 0 0 1 2.5 2.5V18M3 15h18M5 9V6.5A1.5 1.5 0 0 1 6.5 5h11A1.5 1.5 0 0 1 19 6.5V9M3 18v2M21 18v2" />
    </Line>
  )
}

/** Door: rooms free. */
export function DoorIcon() {
  return (
    <Line size={16}>
      <path d="M6 21V4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21M3 21h18M14.5 12h.01" />
    </Line>
  )
}

/** Building: the kind of property (hotel, resort…). */
export function BuildingIcon() {
  return (
    <Line size={16}>
      <path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M16 9h2a2 2 0 0 1 2 2v10M2 21h20M8 7h4M8 11h4M8 15h4" />
    </Line>
  )
}

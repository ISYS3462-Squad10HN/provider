import type { ReactNode } from 'react'

/*
 * Pictures for notices (48px), empty states (48px) and full-page messages (64px): flat shapes, white paper,
 * light grey parts, ink dark parts and one gold accent, never indigo (`--pic-*`, DESIGN.md §6.3; approved 12 Dec on
 * phase2b/round12-pictures.html). Decorative: the text next to them says the same thing.
 */

interface PictureProps {
  /** 48 on notices and empty states, 64 on full-page messages. */
  size?: number
}

function Picture({ size = 48, children }: PictureProps & { children: ReactNode }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true">
      {children}
    </svg>
  )
}

/** A calendar page with a clock: dates and deadlines (Partner network renewal). */
export function CalendarPicture(props: PictureProps) {
  return (
    <Picture {...props}>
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
    </Picture>
  )
}

/** A clipboard with ticks: getting started (W-01 first use). */
export function ChecklistPicture(props: PictureProps) {
  return (
    <Picture {...props}>
      <rect
        x="9"
        y="8"
        width="30"
        height="36"
        rx="5"
        fill="var(--pic-paper)"
        stroke="var(--pic-edge)"
      />
      <rect x="17" y="5" width="14" height="7" rx="3" fill="var(--pic-strip)" />
      <path
        d="m14 20 2 2 4-4M14 29l2 2 4-4"
        stroke="var(--pic-dark)"
        strokeWidth="2"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="23" y="19" width="11" height="3" rx="1.5" fill="var(--pic-square)" />
      <rect x="23" y="28" width="11" height="3" rx="1.5" fill="var(--pic-square)" />
      <rect x="14" y="36" width="6" height="3" rx="1.5" fill="var(--pic-square)" />
      <rect x="23" y="36" width="11" height="3" rx="1.5" fill="var(--pic-square)" />
    </Picture>
  )
}

/** A reception bell: no booking requests waiting (W-01 Pending empty). */
export function BellPicture(props: PictureProps) {
  return (
    <Picture {...props}>
      <rect
        x="7"
        y="35"
        width="34"
        height="6"
        rx="3"
        fill="var(--pic-square)"
        stroke="var(--pic-edge)"
      />
      <path d="M10 35a14 14 0 0 1 28 0Z" fill="var(--pic-paper)" stroke="var(--pic-edge)" />
      <path
        d="M15 31a9 9 0 0 1 6-7"
        stroke="var(--pic-square)"
        strokeWidth="2.5"
        fill="none"
        strokeLinecap="round"
      />
      <rect x="21" y="14" width="6" height="5" rx="1.5" fill="var(--pic-dark)" />
      <rect x="19" y="10" width="10" height="5" rx="2.5" fill="var(--pic-strip)" />
    </Picture>
  )
}

/** An envelope with a gold dot: check your email (F-03 activation). */
export function MailPicture(props: PictureProps) {
  return (
    <Picture {...props}>
      <rect
        x="5"
        y="12"
        width="38"
        height="26"
        rx="5"
        fill="var(--pic-paper)"
        stroke="var(--pic-edge)"
      />
      <path
        d="m7 15 17 13 17-13"
        stroke="var(--pic-dark)"
        strokeWidth="2"
        fill="none"
        strokeLinejoin="round"
      />
      <circle cx="37" cy="13" r="6" fill="var(--pic-strip)" />
    </Picture>
  )
}

/** An envelope with a tick: account ready (F-04). */
export function MailDonePicture(props: PictureProps) {
  return (
    <Picture {...props}>
      <rect
        x="5"
        y="12"
        width="38"
        height="26"
        rx="5"
        fill="var(--pic-paper)"
        stroke="var(--pic-edge)"
      />
      <path
        d="m7 15 17 13 17-13"
        stroke="var(--pic-square)"
        strokeWidth="2"
        fill="none"
        strokeLinejoin="round"
      />
      <circle cx="35" cy="34" r="9" fill="var(--pic-dark)" />
      <path
        d="m31 34 3 3 5-6"
        stroke="var(--pic-strip)"
        strokeWidth="2.2"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Picture>
  )
}

/** A broken chain: a link that no longer works (F-04 / F-07). */
export function BrokenLinkPicture(props: PictureProps) {
  return (
    <Picture {...props}>
      <rect
        x="5"
        y="17"
        width="18"
        height="12"
        rx="6"
        fill="none"
        stroke="var(--pic-dark)"
        strokeWidth="3"
        transform="rotate(-35 14 23)"
      />
      <rect
        x="25"
        y="19"
        width="18"
        height="12"
        rx="6"
        fill="none"
        stroke="var(--pic-dark)"
        strokeWidth="3"
        transform="rotate(-35 34 25)"
      />
      <path
        d="M22 10v5M27 38v-5M33 12l-3 4M16 36l3-4"
        stroke="var(--pic-strip)"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </Picture>
  )
}

/** A key with a gold tag: password reset email sent (F-06). */
export function KeyPicture(props: PictureProps) {
  return (
    <Picture {...props}>
      <circle
        cx="16"
        cy="20"
        r="9"
        fill="var(--pic-paper)"
        stroke="var(--pic-dark)"
        strokeWidth="3"
      />
      <circle cx="16" cy="20" r="3" fill="var(--pic-square)" />
      <path
        d="M24 24 40 38M33 32l-3 4M37 35l-3 4"
        stroke="var(--pic-dark)"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <rect
        x="29"
        y="6"
        width="13"
        height="9"
        rx="2"
        fill="var(--pic-strip)"
        transform="rotate(15 35 10)"
      />
    </Picture>
  )
}

/** An hourglass: signed out after a while (S-03). */
export function HourglassPicture(props: PictureProps) {
  return (
    <Picture {...props}>
      <rect x="11" y="6" width="26" height="4" rx="2" fill="var(--pic-dark)" />
      <rect x="11" y="38" width="26" height="4" rx="2" fill="var(--pic-dark)" />
      <path
        d="M14 10h20c0 8-7 10-7 14s7 6 7 14H14c0-8 7-10 7-14s-7-6-7-14Z"
        fill="var(--pic-paper)"
        stroke="var(--pic-edge)"
      />
      <path d="M17 38c1-4 5-6 7-6s6 2 7 6Z" fill="var(--pic-strip)" />
      <path d="M20 16h8l-4 5Z" fill="var(--pic-strip)" />
    </Picture>
  )
}

/** A signpost: page not found (S-01). */
export function SignpostPicture(props: PictureProps) {
  return (
    <Picture {...props}>
      <rect x="22" y="8" width="4" height="34" rx="2" fill="var(--pic-dark)" />
      <path d="M10 11h24l5 5-5 5H10Z" fill="var(--pic-strip)" />
      <path d="M38 24H14l-5 5 5 5h24Z" fill="var(--pic-paper)" stroke="var(--pic-edge)" />
      <rect x="16" y="42" width="16" height="3" rx="1.5" fill="var(--pic-square)" />
    </Picture>
  )
}

/** A hanging sign: back in a moment (S-02). */
export function ClosedSignPicture(props: PictureProps) {
  return (
    <Picture {...props}>
      <path
        d="M24 6 12 18M24 6l12 12"
        stroke="var(--pic-dark)"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="24" cy="6" r="2.5" fill="var(--pic-strip)" />
      <rect
        x="7"
        y="18"
        width="34"
        height="22"
        rx="5"
        fill="var(--pic-paper)"
        stroke="var(--pic-edge)"
      />
      <rect x="13" y="25" width="22" height="3" rx="1.5" fill="var(--pic-dark)" />
      <rect x="16" y="31" width="16" height="3" rx="1.5" fill="var(--pic-square)" />
    </Picture>
  )
}

/** A receipt with a tick: Partner network paid (W-11). */
export function ReceiptDonePicture(props: PictureProps) {
  return (
    <Picture {...props}>
      <path
        d="M11 5h26v38l-4-3-4 3-5-3-5 3-4-3-4 3Z"
        fill="var(--pic-paper)"
        stroke="var(--pic-edge)"
      />
      <rect x="16" y="12" width="16" height="3" rx="1.5" fill="var(--pic-square)" />
      <rect x="16" y="18" width="10" height="3" rx="1.5" fill="var(--pic-square)" />
      <circle cx="31" cy="30" r="8" fill="var(--pic-dark)" />
      <path
        d="m27.5 30 2.5 2.5 4.5-5"
        stroke="var(--pic-strip)"
        strokeWidth="2.2"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Picture>
  )
}

/** A receipt with a cross: payment cancelled (W-11). */
export function ReceiptCancelledPicture(props: PictureProps) {
  return (
    <Picture {...props}>
      <path
        d="M11 5h26v38l-4-3-4 3-5-3-5 3-4-3-4 3Z"
        fill="var(--pic-paper)"
        stroke="var(--pic-edge)"
      />
      <rect x="16" y="12" width="16" height="3" rx="1.5" fill="var(--pic-square)" />
      <rect x="16" y="18" width="10" height="3" rx="1.5" fill="var(--pic-square)" />
      <circle cx="31" cy="30" r="8" fill="var(--pic-square)" stroke="var(--pic-edge)" />
      <path d="m28 27 6 6m0-6-6 6" stroke="var(--pic-dark)" strokeWidth="2" strokeLinecap="round" />
    </Picture>
  )
}

/** A building with a gold door: branches (W-03 empty). */
export function BuildingPicture(props: PictureProps) {
  return (
    <Picture {...props}>
      <rect
        x="10"
        y="8"
        width="28"
        height="34"
        rx="3"
        fill="var(--pic-paper)"
        stroke="var(--pic-edge)"
      />
      <rect x="15" y="13" width="5" height="5" rx="1" fill="var(--pic-square)" />
      <rect x="22" y="13" width="5" height="5" rx="1" fill="var(--pic-square)" />
      <rect x="29" y="13" width="5" height="5" rx="1" fill="var(--pic-square)" />
      <rect x="15" y="22" width="5" height="5" rx="1" fill="var(--pic-square)" />
      <rect x="22" y="22" width="5" height="5" rx="1" fill="var(--pic-square)" />
      <rect x="29" y="22" width="5" height="5" rx="1" fill="var(--pic-square)" />
      <rect x="20" y="31" width="9" height="11" rx="1.5" fill="var(--pic-strip)" />
      <rect x="6" y="40" width="36" height="3" rx="1.5" fill="var(--pic-dark)" />
    </Picture>
  )
}

/** A bed with a gold pillow: rooms (W-04 empty). */
export function BedPicture(props: PictureProps) {
  return (
    <Picture {...props}>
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
    </Picture>
  )
}

/** A price tag: discount packages (W-07 empty). */
export function PriceTagPicture(props: PictureProps) {
  return (
    <Picture {...props}>
      <path
        d="M8 22V10a3 3 0 0 1 3-3h12l18 18-16 16Z"
        fill="var(--pic-paper)"
        stroke="var(--pic-edge)"
      />
      <circle cx="15" cy="14" r="3.5" fill="var(--pic-strip)" />
      <path d="m21 33 10-10" stroke="var(--pic-dark)" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="22" cy="26" r="2.2" fill="var(--pic-dark)" />
      <circle cx="30" cy="31" r="2.2" fill="var(--pic-dark)" />
    </Picture>
  )
}

/** A gold star: ratings (W-08 empty). */
export function StarPicture(props: PictureProps) {
  return (
    <Picture {...props}>
      <path
        d="m24 6 5.4 11 12 1.7-8.7 8.5 2 12L24 33.6 13.3 39.2l2-12-8.7-8.5 12-1.7Z"
        fill="var(--pic-strip)"
        stroke="var(--pic-dark)"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </Picture>
  )
}

/** A magnifier: no search results (W-12). */
export function MagnifierPicture(props: PictureProps) {
  return (
    <Picture {...props}>
      <circle
        cx="21"
        cy="21"
        r="12"
        fill="var(--pic-paper)"
        stroke="var(--pic-dark)"
        strokeWidth="3"
      />
      <path
        d="M15 18a7 7 0 0 1 5-4"
        stroke="var(--pic-square)"
        strokeWidth="2.5"
        fill="none"
        strokeLinecap="round"
      />
      <path d="m30 30 10 10" stroke="var(--pic-strip)" strokeWidth="5" strokeLinecap="round" />
    </Picture>
  )
}

/** An archive box with a gold label: archived rooms (W-06 empty). */
export function ArchiveBoxPicture(props: PictureProps) {
  return (
    <Picture {...props}>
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
    </Picture>
  )
}

/** A bank card with a warning: refund failed (W-01 notice). */
export function BankCardPicture(props: PictureProps) {
  return (
    <Picture {...props}>
      <rect
        x="5"
        y="11"
        width="34"
        height="24"
        rx="4"
        fill="var(--pic-paper)"
        stroke="var(--pic-edge)"
      />
      <rect x="5" y="16" width="34" height="5" fill="var(--pic-dark)" />
      <rect x="10" y="26" width="7" height="5" rx="1.5" fill="var(--pic-strip)" />
      <circle cx="36" cy="34" r="8" fill="var(--pic-dark)" />
      <rect x="35" y="29" width="2" height="6" rx="1" fill="var(--pic-paper)" />
      <circle cx="36" cy="38" r="1.2" fill="var(--pic-paper)" />
    </Picture>
  )
}

/** An ID card: finish your profile (F-05). */
export function ProfileCardPicture(props: PictureProps) {
  return (
    <Picture {...props}>
      <rect
        x="5"
        y="9"
        width="38"
        height="30"
        rx="5"
        fill="var(--pic-paper)"
        stroke="var(--pic-edge)"
      />
      <circle cx="17" cy="21" r="5" fill="var(--pic-square)" />
      <path d="M10 33a7 7 0 0 1 14 0Z" fill="var(--pic-square)" />
      <rect x="27" y="17" width="11" height="3" rx="1.5" fill="var(--pic-dark)" />
      <rect x="27" y="23" width="9" height="3" rx="1.5" fill="var(--pic-square)" />
      <rect x="27" y="29" width="7" height="3" rx="1.5" fill="var(--pic-strip)" />
    </Picture>
  )
}

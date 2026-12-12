interface NorenMarkProps {
  /** Height in pixels; the mark is 1.3 times as wide as it is tall. */
  size?: number
  /** Accessible name; leave empty when the wordmark beside it already says "RoomScanner". */
  label?: string
}

/**
 * The RoomScanner mark: a noren, the split curtain hung at an inn's entrance to say "we're open".
 * Indigo curtain with two cut-outs on a gold rod; reads down to 16px. The view box is cropped to the drawing, so its
 * bottom edge can sit on the text baseline next to it.
 */
export function NorenMark({ size = 18, label }: NorenMarkProps) {
  return (
    <svg
      width={Math.round(size * 1.3)}
      height={size}
      viewBox="3 4 26 20"
      role={label ? 'img' : undefined}
      aria-hidden={label ? undefined : true}
      aria-label={label}
    >
      {/* The rod the curtain hangs from: gold, the second brand colour. */}
      <rect x="3" y="4" width="26" height="3" rx="1.5" fill="var(--gold)" />
      <path d="M5 9h22v12.5a2.5 2.5 0 0 1-2.5 2.5h-17A2.5 2.5 0 0 1 5 21.5Z" fill="var(--brand)" />
      <rect x="12.2" y="12.5" width="1.8" height="11.5" fill="var(--on-brand)" />
      <rect x="18" y="12.5" width="1.8" height="11.5" fill="var(--on-brand)" />
    </svg>
  )
}

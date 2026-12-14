interface NorenMarkProps {
  /** Height in pixels; the mark is 1.3 times as wide as it is tall. */
  size?: number
  /** Accessible name; leave empty when the wordmark beside it already says "RoomScanner". */
  label?: string
  /**
   * colour: gold rod + indigo curtain (default, on white).
   * mono: everything in the current text colour (one-colour print, stamps, faxes).
   * reversed: gold rod + white curtain, for dark backgrounds.
   */
  tone?: 'colour' | 'mono' | 'reversed'
}

const FILLS = {
  colour: { rod: 'var(--gold)', curtain: 'var(--brand)' },
  mono: { rod: 'currentColor', curtain: 'currentColor' },
  reversed: { rod: 'var(--gold)', curtain: 'var(--on-brand)' },
}

/**
 * The RoomScanner mark: a noren, the split curtain hung at an inn's entrance to say "we're open".
 * The two slits are holes (even-odd fill), so whatever is behind shows through on any background.
 * The view box is cropped to the drawing, so its bottom edge can sit on the text baseline next to it.
 */
export function NorenMark({ size = 18, label, tone = 'colour' }: NorenMarkProps) {
  const fill = FILLS[tone]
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
      <rect x="3" y="4" width="26" height="3" rx="1.5" fill={fill.rod} />
      <path
        fillRule="evenodd"
        d="M5 9h22v12.5a2.5 2.5 0 0 1-2.5 2.5h-17A2.5 2.5 0 0 1 5 21.5ZM12.2 12.5h1.8V24h-1.8ZM18 12.5h1.8V24H18Z"
        fill={fill.curtain}
      />
    </svg>
  )
}

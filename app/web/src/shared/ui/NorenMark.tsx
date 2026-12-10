interface NorenMarkProps {
  size?: number
  /** Accessible name; leave empty when the wordmark beside it already says "RoomScanner". */
  label?: string
}

/**
 * The RoomScanner mark: a noren, the split curtain hung at an inn's entrance to say "we're open".
 * Brand colour with two cut-outs; reads down to 16px.
 */
export function NorenMark({ size = 28, label }: NorenMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      role={label ? 'img' : undefined}
      aria-hidden={label ? undefined : true}
      aria-label={label}
    >
      <rect x="3" y="4" width="26" height="3" rx="1.5" fill="var(--brand)" />
      <path d="M5 9h22v12.5a2.5 2.5 0 0 1-2.5 2.5h-17A2.5 2.5 0 0 1 5 21.5Z" fill="var(--brand)" />
      <rect x="12.2" y="12.5" width="1.8" height="11.5" fill="var(--on-brand)" />
      <rect x="18" y="12.5" width="1.8" height="11.5" fill="var(--on-brand)" />
    </svg>
  )
}

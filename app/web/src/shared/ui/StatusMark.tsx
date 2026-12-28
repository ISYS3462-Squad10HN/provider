import styles from './StatusMark.module.css'

/**
 * The round marks every status uses (DESIGN.md §2.4, §2.5): a symbol on the status colour, always next to a word.
 * done: green tick · waiting: gold clock (needs you, or ends soon) · clock: grey clock (being confirmed) ·
 * cancelled: grey cross · ended: grey bar (no longer running) · none: empty grey ring (never started) ·
 * problem: red "!".
 */
export type StatusKind = 'done' | 'waiting' | 'clock' | 'cancelled' | 'ended' | 'none' | 'problem'

const PATHS: Record<StatusKind, string> = {
  done: 'm7.5 12.5 3 3 6-6.5',
  waiting: 'M12 7v5l3 2',
  clock: 'M12 7v5l3 2',
  cancelled: 'M8.5 8.5l7 7M15.5 8.5l-7 7',
  ended: 'M7.5 12h9',
  none: '',
  problem: 'M12 7.5v5.5M12 16.5v.01',
}

/** 16px beside words in tables, 24px in a card title, 28px in the booking status block. */
export function StatusMark({ kind, size = 16 }: { kind: StatusKind; size?: number }) {
  // The same 1.8px line at every size.
  const stroke = (1.8 * 24) / size
  return (
    <svg
      className={`${styles.mark} ${styles[kind]}`}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
    >
      {kind === 'none' ? (
        <circle cx="12" cy="12" r={12 - stroke / 2} strokeWidth={stroke} />
      ) : (
        <>
          <circle cx="12" cy="12" r="12" />
          <path d={PATHS[kind]} strokeWidth={stroke} />
        </>
      )}
    </svg>
  )
}

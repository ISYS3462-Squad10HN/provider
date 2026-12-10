import { useId } from 'react'
import styles from './Seal.module.css'

interface SealProps {
  /** logo: square RoomScanner seal. stamp: round seal shown next to "Confirmed". */
  kind?: 'logo' | 'stamp'
  size?: number
  /** Accessible name. Leave empty when a visible word beside the seal already says it (e.g. "Confirmed"). */
  label?: string
}

// Ink texture only where it can be seen; small seals stay crisp so the letters read.
const TEXTURE_FROM = 64

/** RS seal in the hakubun style: solid persimmon, letters cut out in paper colour. */
export function Seal({ kind = 'logo', size = 36, label }: SealProps) {
  const filterId = useId()
  const textured = size >= TEXTURE_FROM
  const filter = textured ? `url(#${CSS.escape(filterId)})` : undefined
  const decorative = !label

  return (
    <svg
      className={[styles.seal, kind === 'stamp' && styles.stamp].filter(Boolean).join(' ')}
      width={size}
      height={size}
      viewBox="0 0 100 100"
      role={decorative ? undefined : 'img'}
      aria-hidden={decorative || undefined}
      aria-label={label}
    >
      {textured ? (
        <defs>
          <filter id={filterId} x="-5%" y="-5%" width="110%" height="110%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.25"
              numOctaves="2"
              seed="7"
              result="edge"
            />
            <feDisplacementMap in="SourceGraphic" in2="edge" scale="2" result="moved" />
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.18"
              numOctaves="3"
              seed="3"
              result="grain"
            />
            <feColorMatrix
              in="grain"
              type="matrix"
              values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -9 7.1"
              result="gaps"
            />
            <feComposite in="moved" in2="gaps" operator="in" />
          </filter>
        </defs>
      ) : null}
      <g filter={filter}>
        {kind === 'logo' ? (
          <>
            <rect x="3" y="3" width="94" height="94" rx="8" fill="var(--persimmon)" />
            <text
              className={styles.letters}
              x="50"
              y="50"
              fontSize="38"
              textAnchor="middle"
              fill="var(--persimmon-paper)"
            >
              R
            </text>
            <text
              className={styles.letters}
              x="50"
              y="86"
              fontSize="38"
              textAnchor="middle"
              fill="var(--persimmon-paper)"
            >
              S
            </text>
          </>
        ) : (
          <>
            <circle cx="50" cy="50" r="47" fill="var(--persimmon)" />
            <text
              className={styles.letters}
              x="50"
              y="63"
              fontSize="34"
              textAnchor="middle"
              fill="var(--persimmon-paper)"
            >
              RS
            </text>
          </>
        )}
      </g>
    </svg>
  )
}

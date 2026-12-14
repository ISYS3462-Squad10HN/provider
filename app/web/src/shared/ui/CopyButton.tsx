import { useEffect, useState } from 'react'
import styles from './CopyButton.module.css'

interface CopyButtonProps {
  value: string
  /** What is copied, for screen readers: "Copy booking ID". */
  label: string
}

/** Small icon button that copies a value; says "Copied" for a moment. */
export function CopyButton({ value, label }: CopyButtonProps) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1600)
    return () => clearTimeout(timer)
  }, [copied])

  return (
    <span className={styles.wrap}>
      <button
        type="button"
        className={styles.button}
        aria-label={label}
        title={label}
        onClick={async () => {
          await navigator.clipboard.writeText(value)
          setCopied(true)
        }}
      >
        <svg
          viewBox="0 0 20 20"
          width="16"
          height="16"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        >
          {copied ? (
            <path d="m5 10.5 3.2 3L15 6.5" strokeLinecap="round" />
          ) : (
            <>
              <rect x="7" y="7" width="9" height="10" rx="1.5" />
              <path d="M13 4.5V4a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h.5" />
            </>
          )}
        </svg>
      </button>
      <span className={styles.tip} role="status">
        {copied ? 'Copied' : ''}
      </span>
    </span>
  )
}

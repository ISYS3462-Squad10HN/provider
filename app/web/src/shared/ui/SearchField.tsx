import { useId, useRef, type InputHTMLAttributes } from 'react'
import styles from './SearchField.module.css'

interface SearchFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  /** Read by screen readers; the placeholder says what can be searched. */
  label: string
  /** Shows a grey ✕ while there is text; clears it and puts the cursor back in the box. */
  onClear?: () => void
}

/**
 * Search box with a magnifier. Looks and focuses like every other field (one 2px indigo border, no ring); the
 * browser's own clear button is replaced by ours, which is grey like the magnifier.
 */
export function SearchField({ label, id, className, onClear, value, ...rest }: SearchFieldProps) {
  const autoId = useId()
  const inputId = id ?? autoId
  const inputRef = useRef<HTMLInputElement>(null)
  const hasText = String(value ?? '').length > 0
  return (
    <div className={[styles.wrap, className].filter(Boolean).join(' ')}>
      <label htmlFor={inputId} className="sr-only">
        {label}
      </label>
      <svg className={styles.icon} viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
        <circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.7" />
        <path d="m13 13 4 4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
      <input
        ref={inputRef}
        id={inputId}
        type="search"
        className={[styles.input, onClear && styles.withClear].filter(Boolean).join(' ')}
        value={value}
        {...rest}
      />
      {onClear && hasText ? (
        <button
          type="button"
          className={styles.clear}
          aria-label="Clear search"
          onClick={() => {
            onClear()
            inputRef.current?.focus()
          }}
        >
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
            <path
              d="M7 7l10 10M17 7 7 17"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </svg>
        </button>
      ) : null}
    </div>
  )
}

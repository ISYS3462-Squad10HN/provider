import { useId, type InputHTMLAttributes } from 'react'
import styles from './SearchField.module.css'

interface SearchFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  /** Read by screen readers; the placeholder says what can be searched. */
  label: string
}

/** Search box with a magnifier. The label is for screen readers; the placeholder shows what to type. */
export function SearchField({ label, id, className, ...rest }: SearchFieldProps) {
  const autoId = useId()
  const inputId = id ?? autoId
  return (
    <div className={[styles.wrap, className].filter(Boolean).join(' ')}>
      <label htmlFor={inputId} className="sr-only">
        {label}
      </label>
      <svg className={styles.icon} viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
        <circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.7" />
        <path d="m13 13 4 4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
      <input id={inputId} type="search" className={styles.input} {...rest} />
    </div>
  )
}

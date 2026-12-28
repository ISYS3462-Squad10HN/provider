import { useId, type ReactNode } from 'react'
import styles from './ValueBox.module.css'

interface ValueBoxProps {
  label: string
  /** The value as text. Leave out with `secret` (a password that is set but never shown). */
  children?: ReactNode
  /** Shows the same eight dots for any password, so its length is never shown. */
  secret?: boolean
  /** Inside the box on the right, e.g. a quiet "Change" button that opens a dialog. */
  action?: ReactNode
  /** Under the box, like a field's hint. */
  hint?: ReactNode
}

/**
 * A value that is shown but not typed into here, drawn in the shape of a field: 48px, grey fill, light outline
 * (round 26: password 3A; also a Google account's email). The action inside opens wherever it is changed.
 */
export function ValueBox({ label, children, secret, action, hint }: ValueBoxProps) {
  const id = useId()
  return (
    <div className={styles.field}>
      <span className={styles.label} id={`${id}-label`}>
        {label}
      </span>
      <div className={styles.box} role="group" aria-labelledby={`${id}-label`}>
        <span className={styles.value}>
          {secret ? (
            <>
              <span aria-hidden="true" className={styles.dots}>
                ••••••••
              </span>
              <span className="sr-only">Set, not shown</span>
            </>
          ) : (
            children
          )}
        </span>
        {action}
      </div>
      {hint ? <div className={styles.hint}>{hint}</div> : null}
    </div>
  )
}

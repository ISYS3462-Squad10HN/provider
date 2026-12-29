import { useId, type ReactNode } from 'react'
import styles from './ValueBox.module.css'

interface ValueBoxProps {
  label: string
  children: ReactNode
  /** Under the box, like a field's hint. */
  hint?: ReactNode
}

/**
 * A value that is shown but not typed into here, drawn in the shape of a field: 48px, grey fill, light outline
 * (an email that can't be changed).
 */
export function ValueBox({ label, children, hint }: ValueBoxProps) {
  const id = useId()
  return (
    <div className={styles.field}>
      <span className={styles.label} id={`${id}-label`}>
        {label}
      </span>
      <div className={styles.box} role="group" aria-labelledby={`${id}-label`}>
        <span className={styles.value}>{children}</span>
      </div>
      {hint ? <div className={styles.hint}>{hint}</div> : null}
    </div>
  )
}

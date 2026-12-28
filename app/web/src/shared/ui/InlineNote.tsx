import type { ReactNode } from 'react'
import styles from './InlineNote.module.css'

interface InlineNoteProps {
  tone?: 'success' | 'error'
  children: ReactNode
}

/** Short result shown next to the button that caused it, e.g. "Saved just now". Replaces success banners. */
export function InlineNote({ tone = 'success', children }: InlineNoteProps) {
  return (
    <span className={`${styles.note} ${styles[tone]}`} role="status">
      <span aria-hidden="true">{tone === 'success' ? '✓' : '!'}</span>
      {children}
    </span>
  )
}

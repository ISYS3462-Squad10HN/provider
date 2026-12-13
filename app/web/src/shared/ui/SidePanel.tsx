import { useEffect, useId, useRef, type ReactNode } from 'react'
import { IconButton } from './IconButton'
import styles from './SidePanel.module.css'

interface SidePanelProps {
  title: string
  onClose: () => void
  children: ReactNode
}

/**
 * One item in detail beside its list (booking W-02, discount package W-07).
 * Wide screens: a column beside the list. Tablets: slides over from the right. Phones: a sheet from the bottom.
 * Focus moves to the title when it opens; Esc closes it unless a dialog is open on top.
 */
export function SidePanel({ title, onClose, children }: SidePanelProps) {
  const headingRef = useRef<HTMLHeadingElement>(null)
  const titleId = useId()

  useEffect(() => {
    headingRef.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <>
      <div className={styles.backdrop} onClick={onClose} aria-hidden="true" />
      <aside className={styles.panel} aria-labelledby={titleId}>
        <div className={styles.head}>
          <h2 id={titleId} ref={headingRef} tabIndex={-1}>
            {title}
          </h2>
          <IconButton icon="close" label="Close" onClick={onClose} />
        </div>
        {children}
      </aside>
    </>
  )
}

/** The panel's buttons; on tablets and phones they stay pinned to the bottom. */
export function SidePanelActions({ children }: { children: ReactNode }) {
  return <div className={styles.actions}>{children}</div>
}

/** One line while the panel's data loads. */
export function SidePanelLoading({ children }: { children: ReactNode }) {
  return (
    <div className={styles.loading} role="status">
      {children}
    </div>
  )
}

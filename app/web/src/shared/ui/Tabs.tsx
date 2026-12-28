import { useRef, type KeyboardEvent } from 'react'
import styles from './Tabs.module.css'

export interface TabItem<T extends string> {
  id: T
  label: string
  /** Shown as a badge only when above zero: use it for things that need action. */
  count?: number
}

interface TabsProps<T extends string> {
  label: string
  items: TabItem<T>[]
  value: T
  onChange: (id: T) => void
  /** id of the element the tabs control. */
  panelId: string
}

/** Tabs with counts. Arrow keys move between tabs; only the selected tab is in the Tab order. */
export function Tabs<T extends string>({ label, items, value, onChange, panelId }: TabsProps<T>) {
  const refs = useRef(new Map<T, HTMLButtonElement>())

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    const to = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : index + step
    if (to === index || (!step && event.key !== 'Home' && event.key !== 'End')) return
    event.preventDefault()
    const next = items[(to + items.length) % items.length]
    onChange(next.id)
    refs.current.get(next.id)?.focus()
  }

  return (
    <div role="tablist" aria-label={label} className={styles.tabs}>
      {items.map((item, index) => {
        const selected = item.id === value
        return (
          <button
            key={item.id}
            ref={(el) => {
              if (el) refs.current.set(item.id, el)
              else refs.current.delete(item.id)
            }}
            type="button"
            role="tab"
            id={`tab-${item.id}`}
            aria-selected={selected}
            aria-controls={panelId}
            tabIndex={selected ? 0 : -1}
            className={styles.tab}
            onClick={() => onChange(item.id)}
            onKeyDown={(e) => onKeyDown(e, index)}
          >
            {item.label}
            {item.count ? (
              <span className={styles.count}>
                {item.count > 99 ? '99+' : item.count}
                <span className="sr-only"> waiting</span>
              </span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}

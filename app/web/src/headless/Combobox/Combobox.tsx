import { useEffect, useId, useLayoutEffect, useRef } from 'react'
import { TextField } from '@/shared/ui'
import styles from './Combobox.module.css'
import { useCombobox, type ComboOption } from './useCombobox'

interface ComboboxProps {
  id?: string
  label: string
  /** What is being chosen, for the messages: "cities". */
  many: string
  options: ComboOption[]
  value: string
  onChange: (value: string) => void
  placeholder?: string
  hint?: string
  error?: string
  disabled?: boolean
  required?: boolean
}

/**
 * Keeps the list under its field, or above it when there is more room there. It is a popover: drawn over everything,
 * so a dialog or a scrolling box around the field doesn't cut it off.
 */
function usePlacedPopup(open: boolean) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const popup = ref.current
    const field = popup?.parentElement
    if (!open || !popup || !field) return
    if ('showPopover' in popup) {
      popup.popover = 'manual'
      popup.showPopover()
    }
    const place = () => {
      const box = field.getBoundingClientRect()
      const below = window.innerHeight - box.bottom
      const above = below < popup.offsetHeight + GAP && box.top > below
      popup.style.left = `${box.left}px`
      popup.style.width = `${box.width}px`
      popup.style.top = above ? 'auto' : `${box.bottom + GAP}px`
      popup.style.bottom = above ? `${window.innerHeight - box.top + GAP}px` : 'auto'
    }
    place()
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
    }
  }, [open])
  return ref
}
const GAP = 4

// Default look on top of useCombobox: a text field with a list under it, for choosing one of very many.
export function Combobox({ id, many, options, value, onChange, ...field }: ComboboxProps) {
  const box = useCombobox({ options, value, onChange })
  const autoId = useId()
  const listId = `${id ?? autoId}-list`
  const optionId = (index: number) => `${listId}-${index}`
  const activeRef = useRef<HTMLLIElement>(null)
  const popupRef = usePlacedPopup(box.open)

  useEffect(() => {
    activeRef.current?.scrollIntoView?.({ block: 'nearest' })
  }, [box.active])

  const count =
    box.total === 0
      ? `No ${many} match`
      : box.total > box.shown.length
        ? `First ${box.shown.length} of ${box.total.toLocaleString('en')} ${many}. Type more to narrow it down.`
        : null

  return (
    <TextField
      {...field}
      id={id}
      role="combobox"
      aria-expanded={box.open}
      aria-controls={listId}
      aria-autocomplete="list"
      aria-activedescendant={box.active >= 0 ? optionId(box.active) : undefined}
      autoComplete="off"
      spellCheck={false}
      value={box.text}
      onChange={(e) => box.type(e.target.value)}
      onFocus={(e) => e.target.select()}
      onClick={box.show}
      onBlur={box.leave}
      onKeyDown={box.onKeyDown}
      popup={
        box.open ? (
          // Pressing in the list must not take the focus from the field, or it would close first.
          <div ref={popupRef} className={styles.popup} onMouseDown={(e) => e.preventDefault()}>
            <ul id={listId} role="listbox" aria-label={many} className={styles.list}>
              {box.shown.map((option, i) => (
                <li
                  key={option.value}
                  id={optionId(i)}
                  ref={i === box.active ? activeRef : undefined}
                  role="option"
                  aria-selected={option.value === value}
                  className={styles.option}
                  data-active={i === box.active || undefined}
                  onClick={() => box.choose(option)}
                >
                  {option.label}
                  {option.detail ? <span className={styles.detail}>{option.detail}</span> : null}
                </li>
              ))}
            </ul>
            {count ? (
              <p className={styles.count} role="status">
                {count}
              </p>
            ) : null}
          </div>
        ) : null
      }
    />
  )
}

import { useId } from 'react'
import { Button } from '@/shared/ui'
import styles from './MultiSelect.module.css'
import { useMultiSelect, type Option } from './useMultiSelect'

interface MultiSelectProps<V extends string> {
  label: string
  options: Option<V>[]
  value: V[]
  onChange: (value: V[]) => void
  searchable?: boolean
  /** Select all / Clear: worth it for long lists only. */
  bulk?: boolean
  /** Keep the legend for screen readers when a visible heading already names the group. */
  hideLegend?: boolean
  hint?: string
}

export function MultiSelect<V extends string>({
  label,
  options,
  value,
  onChange,
  searchable = options.length > 8,
  bulk = options.length > 8,
  hideLegend = false,
  hint,
}: MultiSelectProps<V>) {
  const ms = useMultiSelect({ options, value, onChange })
  const id = useId()

  return (
    <fieldset className={styles.group} aria-describedby={hint ? `${id}-hint` : undefined}>
      <legend className={hideLegend ? 'sr-only' : styles.legend}>
        {label}
        {ms.selectedCount > 0 ? (
          <span className={styles.count}> ({ms.selectedCount} selected)</span>
        ) : null}
      </legend>
      {searchable ? (
        <input
          className={styles.filter}
          type="search"
          placeholder="Filter…"
          aria-label={`Filter ${label}`}
          value={ms.filter}
          onChange={(e) => ms.setFilter(e.target.value)}
        />
      ) : null}
      {bulk ? (
        <div className={styles.bulk}>
          <Button variant="ghost" size="small" onClick={ms.selectAll}>
            Select all
          </Button>
          <Button variant="ghost" size="small" onClick={ms.clear}>
            Clear
          </Button>
        </div>
      ) : null}
      <ul className={styles.list}>
        {ms.visible.map((option) => {
          const optionId = `${id}-${option.value}`
          return (
            <li key={option.value}>
              <input
                id={optionId}
                type="checkbox"
                checked={ms.isSelected(option.value)}
                onChange={() => ms.toggle(option.value)}
              />
              <label htmlFor={optionId}>
                {option.icon ? (
                  <span className={styles.icon} aria-hidden="true">
                    {option.icon}
                  </span>
                ) : null}
                {option.label}
              </label>
            </li>
          )
        })}
        {ms.visible.length === 0 ? <li className={styles.none}>No matches</li> : null}
      </ul>
      {hint ? (
        <p id={`${id}-hint`} className={styles.hint}>
          {hint}
        </p>
      ) : null}
    </fieldset>
  )
}

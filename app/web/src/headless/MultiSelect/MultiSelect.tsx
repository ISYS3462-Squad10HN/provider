import { useId } from 'react'
import { useMultiSelect, type Option } from './useMultiSelect'

interface MultiSelectProps<V extends string> {
  label: string
  options: Option<V>[]
  value: V[]
  onChange: (value: V[]) => void
  searchable?: boolean
}

export function MultiSelect<V extends string>({
  label,
  options,
  value,
  onChange,
  searchable = options.length > 8,
}: MultiSelectProps<V>) {
  const ms = useMultiSelect({ options, value, onChange })
  const id = useId()

  return (
    <fieldset className="multiselect">
      <legend>
        {label} <span className="muted">({ms.selectedCount} selected)</span>
      </legend>
      {searchable ? (
        <input
          className="field__input"
          type="search"
          placeholder="Filter…"
          aria-label={`Filter ${label}`}
          value={ms.filter}
          onChange={(e) => ms.setFilter(e.target.value)}
        />
      ) : null}
      <div className="multiselect__bulk">
        <button type="button" className="link-button" onClick={ms.selectAll}>
          Select all
        </button>
        <button type="button" className="link-button" onClick={ms.clear}>
          Clear
        </button>
      </div>
      <ul className="multiselect__list">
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
              <label htmlFor={optionId}>{option.label}</label>
            </li>
          )
        })}
        {ms.visible.length === 0 ? <li className="muted">No matches</li> : null}
      </ul>
    </fieldset>
  )
}

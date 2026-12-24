import { useMemo, useState, type ReactNode } from 'react'

export interface Option<V extends string = string> {
  value: V
  label: string
  /** Small picture before the label. */
  icon?: ReactNode
}

interface UseMultiSelectArgs<V extends string> {
  options: Option<V>[]
  value: V[]
  onChange: (value: V[]) => void
}

// Behaviour only: filter text, toggle, select all / clear. The caller owns the selected values.
export function useMultiSelect<V extends string>({
  options,
  value,
  onChange,
}: UseMultiSelectArgs<V>) {
  const [filter, setFilter] = useState('')
  const selected = useMemo(() => new Set(value), [value])

  const visible = useMemo(() => {
    const term = filter.trim().toLowerCase()
    return term ? options.filter((o) => o.label.toLowerCase().includes(term)) : options
  }, [options, filter])

  return {
    filter,
    setFilter,
    visible,
    isSelected: (v: V) => selected.has(v),
    toggle: (v: V) => onChange(selected.has(v) ? value.filter((x) => x !== v) : [...value, v]),
    selectAll: () => onChange(options.map((o) => o.value)),
    clear: () => onChange([]),
    selectedCount: value.length,
  }
}

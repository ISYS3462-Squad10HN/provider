import { useMemo, useState, type KeyboardEvent } from 'react'

export interface ComboOption {
  value: string
  label: string
  /** Says which one it is when the label alone doesn't, e.g. the country. */
  detail?: string
}

interface UseComboboxArgs {
  options: ComboOption[]
  /** The chosen option's value, or '' for none. */
  value: string
  onChange: (value: string) => void
  /** The most matches shown at once; the rest are found by typing more. */
  limit?: number
}

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

/** Options whose label has the term: those starting with it first, the shortest (closest) of them on top. */
export function matchOptions(options: ComboOption[], text: string) {
  const term = plain(text)
  if (!term) return options
  const starts: ComboOption[] = []
  const contains: ComboOption[] = []
  for (const option of options) {
    const at = plain(option.label).indexOf(term)
    if (at === 0) starts.push(option)
    else if (at > 0) contains.push(option)
  }
  starts.sort((a, b) => a.label.length - b.label.length)
  return [...starts, ...contains]
}

/**
 * Behaviour only: a text field that finds one option in a long list. Typing lets go of the option chosen before, so
 * what is in the field and what is chosen never differ.
 */
export function useCombobox({ options, value, onChange, limit = 50 }: UseComboboxArgs) {
  // What is being typed; null shows the chosen option.
  const [typed, setTyped] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)

  const chosen = options.find((o) => o.value === value)
  const matches = useMemo(() => matchOptions(options, typed ?? ''), [options, typed])
  const shown = matches.slice(0, limit)

  const close = () => {
    setOpen(false)
    setActive(-1)
  }
  const choose = (option: ComboOption) => {
    onChange(option.value)
    setTyped(null)
    close()
  }

  return {
    text: typed ?? chosen?.label ?? '',
    open,
    shown,
    total: matches.length,
    /** The highlighted option's place in `shown`, or -1. */
    active: open && active < shown.length ? active : -1,
    choose,
    show: () => setOpen(true),
    type: (text: string) => {
      setTyped(text)
      if (value) onChange('')
      setOpen(true)
      // Enter takes the best match straight away.
      setActive(text.trim() ? 0 : -1)
    },
    /** Leaving the field: a name typed in full counts as chosen; anything else stays as typed, not chosen. */
    leave: () => {
      close()
      if (typed === null) return
      const same = options.filter((o) => plain(o.label) === plain(typed))
      if (same.length === 1) choose(same[0])
      else if (!typed.trim()) setTyped(null)
    },
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        if (!open) return setOpen(true)
        const step = event.key === 'ArrowDown' ? 1 : -1
        if (shown.length)
          setActive((i) =>
            i < 0 && step < 0 ? shown.length - 1 : (i + step + shown.length) % shown.length,
          )
      } else if (event.key === 'Enter' && open && shown[active]) {
        // Chooses; it doesn't send the form.
        event.preventDefault()
        choose(shown[active])
      } else if (event.key === 'Escape' && open) {
        // Closes the list only, not the dialog around it.
        event.preventDefault()
        event.stopPropagation()
        close()
      }
    },
  }
}

import { useCallback, useEffect, useState, type RefObject } from 'react'

/**
 * Puts the person on the first field that needs fixing. Call the answer together with the state that shows the
 * errors: the focus moves once React has drawn them, however slow the computer is. A timer could be too early.
 */
export function useFocusFirstError(form: RefObject<HTMLElement | null>) {
  const [asked, setAsked] = useState(0)
  useEffect(() => {
    if (asked) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [asked, form])
  return useCallback(() => setAsked((n) => n + 1), [])
}

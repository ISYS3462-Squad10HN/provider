import { useEffect, useRef, type RefObject } from 'react'

/** Opens and closes a native <dialog> as a modal with `open`: focus stays inside and returns on close. */
export function useModalDialog(open: boolean) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])
  return ref
}

/**
 * Esc on a form dialog calls `close`, which asks "Discard your changes?" first when typing would be lost
 * (DESIGN.md §8.9). Chrome lets Esc be blocked only once per click or key press, so a second Esc can close the
 * dialog anyway: while typing is unsaved it opens again at once, with any question still on top of it.
 */
export function useAskBeforeClose(
  dialog: RefObject<HTMLDialogElement | null>,
  dirty: boolean,
  close: () => void,
) {
  useEffect(() => {
    const el = dialog.current
    if (!el) return
    const onCancel = (event: Event) => {
      event.preventDefault()
      // A question inside is a dialog of its own; its Esc is handled there.
      if (event.target === el) close()
    }
    el.addEventListener('cancel', onCancel)
    return () => el.removeEventListener('cancel', onCancel)
  }, [dialog, close])

  const dirtyRef = useRef(dirty)
  useEffect(() => {
    dirtyRef.current = dirty
  }, [dirty])
  useEffect(() => {
    const el = dialog.current
    if (!el) return
    const onForcedClose = () => {
      if (!dirtyRef.current) return
      el.showModal()
      el.querySelectorAll('dialog[open]').forEach((question) => {
        const d = question as HTMLDialogElement
        d.close()
        d.showModal()
      })
    }
    el.addEventListener('close', onForcedClose)
    return () => el.removeEventListener('close', onForcedClose)
  }, [dialog])
}

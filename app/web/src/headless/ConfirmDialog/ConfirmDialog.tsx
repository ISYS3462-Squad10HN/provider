import { useEffect, useId, useRef } from 'react'
import { Alert, Button } from '@/shared/ui'
import type { ConfirmDialogState } from './useConfirmDialog'

interface ConfirmDialogProps {
  state: ConfirmDialogState
}

// Default look on top of useConfirmDialog. Uses the native <dialog>, which traps focus and closes on Esc.
export function ConfirmDialog({ state }: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const { isOpen, options, pending, error, cancel, confirm } = state

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (isOpen && !dialog.open) dialog.showModal()
    if (!isOpen && dialog.open) dialog.close()
  }, [isOpen])

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault()
        cancel()
      }}
    >
      {options ? (
        <>
          <h2 id={titleId}>{options.title}</h2>
          <p>{options.message}</p>
          {error ? <Alert tone="error">{error}</Alert> : null}
          <div className="dialog__actions">
            <Button variant="secondary" onClick={cancel} disabled={pending}>
              {options.cancelLabel ?? 'Cancel'}
            </Button>
            <Button
              variant={options.danger ? 'danger' : options.accent ? 'accent' : 'primary'}
              onClick={confirm}
              busy={pending}
            >
              {options.confirmLabel ?? 'Confirm'}
            </Button>
          </div>
        </>
      ) : null}
    </dialog>
  )
}

import { useCallback, useState } from 'react'

export interface ConfirmOptions {
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
  /** The confirm button is the screen's main action (approving a booking, paying): indigo. */
  accent?: boolean
  onConfirm: () => Promise<unknown> | void
  /** Runs when the dialog is dismissed without confirming. */
  onCancel?: () => void
}

// Behaviour only: open/close, waiting while onConfirm runs, keeping the error if it fails.
export function useConfirmDialog() {
  const [options, setOptions] = useState<ConfirmOptions | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const open = useCallback((next: ConfirmOptions) => {
    setError(null)
    setOptions(next)
  }, [])

  const cancel = useCallback(() => {
    if (pending) return
    options?.onCancel?.()
    setOptions(null)
    setError(null)
  }, [pending, options])

  const confirm = useCallback(async () => {
    if (!options) return
    setPending(true)
    setError(null)
    try {
      await options.onConfirm()
      setOptions((current) => (current === options ? null : current))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Please try again.')
    } finally {
      setPending(false)
    }
  }, [options])

  return { isOpen: options !== null, options, pending, error, open, cancel, confirm }
}

export type ConfirmDialogState = ReturnType<typeof useConfirmDialog>

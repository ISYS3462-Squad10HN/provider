import { useCallback, useRef, useState, type FormEvent } from 'react'
import { ConfirmDialog, useConfirmDialog } from '@/headless/ConfirmDialog'
import { PasswordRules, passwordMeetsRules } from '@/modules/auth'
import { Alert, Button, TextField, useAskBeforeClose, useModalDialog } from '@/shared/ui'
import { useChangePassword } from '../hooks/useProfile'
import styles from './ProfileDialog.module.css'

interface PasswordDialogProps {
  open: boolean
  onClose: () => void
  onChanged: () => void
}

/** D-08: change the password of a local account (proposed; the SRS has no password change). */
export function PasswordDialog({ open, onClose, onChanged }: PasswordDialogProps) {
  const ref = useModalDialog(open)
  return (
    <dialog ref={ref} className={`dialog ${styles.dialog}`} aria-labelledby="password-dialog-title">
      {open ? <PasswordFields onClose={onClose} onChanged={onChanged} dialog={ref} /> : null}
    </dialog>
  )
}

type Errors = Partial<Record<'current' | 'next' | 'repeat', string>>

function check(current: string, next: string, repeat: string): Errors {
  const errors: Errors = {}
  if (!current) errors.current = 'Enter your current password.'
  if (!passwordMeetsRules(next)) errors.next = 'Use a password that meets all four rules below.'
  if (!repeat) errors.repeat = 'Enter the new password again.'
  else if (repeat !== next) errors.repeat = 'The two new passwords don’t match.'
  return errors
}

function PasswordFields({
  onClose,
  onChanged,
  dialog,
}: Omit<PasswordDialogProps, 'open'> & { dialog: ReturnType<typeof useModalDialog> }) {
  const { change, changing } = useChangePassword()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [repeat, setRepeat] = useState('')
  // Checked live once Change password has been tried, as in every other form.
  const [tried, setTried] = useState(false)
  const [wrongCurrent, setWrongCurrent] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const dirty = Boolean(current || next || repeat)

  const discard = useConfirmDialog()
  const { open: askDiscard } = discard
  const close = useCallback(() => {
    if (changing) return
    if (!dirty) return onClose()
    askDiscard({
      title: 'Discard your changes?',
      message: 'Your password stays as it is.',
      confirmLabel: 'Discard changes',
      cancelLabel: 'Keep editing',
      danger: true,
      onConfirm: onClose,
    })
  }, [changing, dirty, onClose, askDiscard])
  useAskBeforeClose(dialog, dirty, close)

  const errors = tried ? check(current, next, repeat) : {}
  const currentError = errors.current ?? wrongCurrent ?? undefined

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setTried(true)
    if (Object.keys(check(current, next, repeat)).length) {
      requestAnimationFrame(() =>
        formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      )
      return
    }
    try {
      await change(current, next)
      onChanged()
    } catch (e) {
      if (e instanceof Error && 'wrongCurrent' in e) {
        setWrongCurrent(e.message)
        requestAnimationFrame(() =>
          formRef.current
            ?.querySelector<HTMLElement>('input[autocomplete="current-password"]')
            ?.focus(),
        )
      } else setError(e instanceof Error ? e.message : 'The password wasn’t changed.')
    }
  }

  return (
    <form ref={formRef} className={styles.form} onSubmit={onSubmit} noValidate>
      <h2 id="password-dialog-title">Change password</h2>
      <p className={styles.note}>Fields marked * are required.</p>

      <TextField
        label="Current password"
        type="password"
        autoComplete="current-password"
        value={current}
        onChange={(e) => {
          setCurrent(e.target.value)
          setWrongCurrent(null)
        }}
        error={currentError}
        required
      />
      <TextField
        label="New password"
        type="password"
        autoComplete="new-password"
        value={next}
        onChange={(e) => setNext(e.target.value)}
        error={errors.next}
        required
        below={<PasswordRules password={next} />}
      />
      <TextField
        label="Repeat new password"
        type="password"
        autoComplete="new-password"
        value={repeat}
        onChange={(e) => setRepeat(e.target.value)}
        error={errors.repeat}
        required
      />

      {error ? <Alert tone="error">{error}</Alert> : null}
      <div className="dialog__actions">
        <Button variant="ghost" type="button" onClick={close} disabled={changing}>
          Cancel
        </Button>
        <Button type="submit" busy={changing}>
          Change password
        </Button>
      </div>
      <ConfirmDialog state={discard} />
    </form>
  )
}

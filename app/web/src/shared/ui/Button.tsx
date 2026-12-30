import type { ButtonHTMLAttributes, Ref } from 'react'
import styles from './Button.module.css'
import { buttonClassName, type ButtonSize, type ButtonVariant } from './buttonClassName'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  /**
   * Waiting for an answer: presses do nothing, but the button keeps the focus. `disabled` would lose it, and then
   * Enter does nothing after the answer either.
   */
  busy?: boolean
  ref?: Ref<HTMLButtonElement>
}

export function Button({
  variant = 'primary',
  size = 'medium',
  busy = false,
  disabled,
  className,
  children,
  type = 'button',
  onClick,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClassName(variant, size, className)}
      disabled={disabled && !busy}
      aria-disabled={busy || undefined}
      aria-busy={busy || undefined}
      onClick={(event) => {
        if (busy) {
          // Also stops a submit button from sending its form again.
          event.preventDefault()
          event.stopPropagation()
        } else onClick?.(event)
      }}
      {...rest}
    >
      {busy ? <span className={styles.spinner} aria-hidden="true" /> : null}
      {children}
    </button>
  )
}

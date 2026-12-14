import styles from './Button.module.css'

export type ButtonVariant = 'accent' | 'primary' | 'secondary' | 'danger' | 'ghost' | 'quiet'
export type ButtonSize = 'medium' | 'small'

/** Class names for a button look, so a link (e.g. "Continue with Google") can look like a button. */
export function buttonClassName(
  variant: ButtonVariant = 'primary',
  size: ButtonSize = 'medium',
  extra?: string,
) {
  return [styles.button, styles[variant], size === 'small' && styles.small, extra]
    .filter(Boolean)
    .join(' ')
}

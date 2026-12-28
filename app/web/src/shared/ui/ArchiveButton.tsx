import type { ButtonHTMLAttributes, ReactNode } from 'react'
import styles from './ArchiveButton.module.css'
import { Button } from './Button'
import { ArchiveIcon } from './icons'

interface ArchiveButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  /** The visible word(s): "Archive" in a table row, "Archive booking" in a panel. */
  children?: ReactNode
  /** Row actions are small; panel actions are full size. */
  size?: 'small' | 'medium'
}

/**
 * Every Archive action looks the same (round 13 option 4B): archive-box icon + word, no underline, no outline,
 * the shared grey hover of borderless buttons. An archive box, never a trash can: archiving keeps the record.
 */
export function ArchiveButton({
  children = 'Archive',
  size = 'small',
  className,
  ...rest
}: ArchiveButtonProps) {
  return (
    <Button
      variant="ghost"
      size={size}
      className={[styles.archive, className].filter(Boolean).join(' ')}
      {...rest}
    >
      <ArchiveIcon />
      {children}
    </Button>
  )
}

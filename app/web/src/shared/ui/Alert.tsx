import type { ReactNode } from 'react'
import styles from './Alert.module.css'

type AlertTone = 'info' | 'success' | 'warning' | 'error'

interface AlertProps {
  tone?: AlertTone
  children: ReactNode
  action?: ReactNode
}

// A symbol with each tone so the meaning never depends on colour alone.
const ICONS: Record<AlertTone, string> = { info: 'i', success: '✓', warning: '!', error: '!' }

export function Alert({ tone = 'info', children, action }: AlertProps) {
  return (
    <div className={`${styles.alert} ${styles[tone]}`} role={tone === 'error' ? 'alert' : 'status'}>
      <div className={styles.text}>
        <span className={styles.icon} aria-hidden="true">
          {ICONS[tone]}
        </span>
        <div>{children}</div>
      </div>
      {action}
    </div>
  )
}

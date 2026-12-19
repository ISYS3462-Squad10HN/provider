import { StatusMark } from '@/shared/ui'
import { passwordChecks } from './rules'
import styles from './PasswordRules.module.css'

/**
 * The four password rules (PP-REG-M01), ticked while the person types. Used under every new-password field
 * (D-08 now; sign-up and "set a new password" later).
 */
export function PasswordRules({ password }: { password: string }) {
  return (
    <ul className={styles.rules} aria-label="Password rules" aria-live="polite">
      {passwordChecks(password).map((rule) => (
        <li key={rule.label} className={rule.met ? styles.met : undefined}>
          <StatusMark kind={rule.met ? 'done' : 'none'} />
          {rule.label}
          <span className="sr-only">{rule.met ? ', done' : ', not yet'}</span>
        </li>
      ))}
    </ul>
  )
}

import { Link } from 'react-router'
import { BrandLockup, buttonClassName, usePageTitle } from '@/shared/ui'
import { rememberReturn } from '../returnTo'
import { authService } from '../services/authService'
import styles from './SignInForm.module.css'

export function RegisterForm() {
  usePageTitle('Create an account')

  return (
    <div className={styles.page}>
      <div className={styles.card}>
        <BrandLockup size="large" />
        <h1>Create an account</h1>
        <a
          className={buttonClassName('primary')}
          href={authService.googleSignInUrl()}
          onClick={() => rememberReturn(undefined)}
        >
          Sign up with Google
        </a>
        <p className={styles.foot}>
          Already registered? <Link to="/sign-in">Sign in</Link>
        </p>
      </div>
    </div>
  )
}

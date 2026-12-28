import { tabStorage } from '@/shared/stores/tabStorage'

/**
 * Where to go after signing in. Password sign-in keeps it in the router state; Google sign-in leaves the app
 * (Google, then /auth/callback), which loses that state, so the address is kept in sessionStorage for the
 * trip. Only addresses inside this app are kept (no other sites).
 */
const KEY = 'sign-in-return'
const FALLBACK = '/bookings'

const isInApp = (path: unknown): path is string =>
  typeof path === 'string' && path.startsWith('/') && !path.startsWith('//')

/** Call just before leaving for Google. */
export function rememberReturn(path: string | undefined) {
  if (isInApp(path)) tabStorage.set(KEY, path)
  else tabStorage.remove(KEY)
}

/** Call once signed in after Google: the kept address (used up), or Bookings. */
export function takeReturn(): string {
  const path = tabStorage.get(KEY)
  tabStorage.remove(KEY)
  return isInApp(path) ? path : FALLBACK
}

/** The address from the router state, when the guard sent someone to sign in. */
export function returnFromState(state: unknown): string {
  const from = (state as { from?: unknown } | null)?.from
  return isInApp(from) ? from : FALLBACK
}

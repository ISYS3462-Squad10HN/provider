import { SessionChangedError } from '@/shared/http/httpClient'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { authService } from '../services/authService'

/**
 * Asks who the token in the store belongs to and signs that provider in. The lookup may refresh the token on the
 * way (a 401), so the token kept is the one in the store afterwards. It takes no token on purpose: every sign-in
 * and session restore ends here, and none of them can put an older token back.
 */
export async function identifyProvider() {
  const me = await authService.me()
  const { accessToken, signIn } = useSessionStore.getState()
  if (!accessToken) throw new SessionChangedError() // signed out while the lookup ran
  signIn(accessToken, { id: me.id, email: me.email, companyName: me.companyName })
}

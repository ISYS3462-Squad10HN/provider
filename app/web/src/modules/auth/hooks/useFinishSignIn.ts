import { useSessionStore } from '@/shared/stores/sessionStore'
import { authService, type AuthTokens } from '../services/authService'

/** Keeps the access token, then asks who signed in: the account service answers with tokens only (PR #89). */
export function useFinishSignIn() {
  const setAccessToken = useSessionStore((s) => s.setAccessToken)
  const signIn = useSessionStore((s) => s.signIn)
  const signOut = useSessionStore((s) => s.signOut)

  return async (tokens: AuthTokens) => {
    setAccessToken(tokens.accessToken)
    try {
      const me = await authService.me()
      signIn(tokens.accessToken, { id: me.id, email: me.email, companyName: me.companyName })
    } catch (error) {
      signOut()
      throw error
    }
  }
}

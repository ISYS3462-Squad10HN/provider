import { useRef } from 'react'
import { pendingSignOut } from '@/shared/stores/pendingSignOut'
import { useSessionStore } from '@/shared/stores/sessionStore'
import type { AuthTokens } from '../services/authService'
import { identifyProvider } from './identifyProvider'

/**
 * Keeps the access token, then asks who signed in: the account service answers with tokens only (PR #89).
 * When that lookup fails nobody is signed in, but a token it refreshed on the way is remembered, so trying again
 * with the same tokens starts from the newer one.
 */
export function useFinishSignIn() {
  const refreshed = useRef<{ from: string; token: string } | null>(null)

  return async ({ accessToken: given }: AuthTokens) => {
    // The new sign-in replaced the refresh cookie, so an earlier sign-out is settled.
    pendingSignOut.clear()
    const { setAccessToken, signOut } = useSessionStore.getState()
    setAccessToken(refreshed.current?.from === given ? refreshed.current.token : given)
    try {
      await identifyProvider()
      refreshed.current = null
    } catch (error) {
      const token = useSessionStore.getState().accessToken
      refreshed.current = token ? { from: given, token } : null
      signOut()
      throw error
    }
  }
}

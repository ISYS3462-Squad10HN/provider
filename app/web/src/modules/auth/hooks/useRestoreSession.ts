import { useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { loadFailed } from '@/shared/http/loadError'
import { isFinalAnswer } from '@/shared/http/temporary'
import { pendingSignOut } from '@/shared/stores/pendingSignOut'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { authService } from '../services/authService'
import { endServerSession } from './endServerSession'
import { identifyProvider } from './identifyProvider'

/**
 * Tries the refresh cookie once when there is no token in memory (e.g. after a reload), then asks who the token
 * belongs to. Only a refused refresh or lookup means signed out. A brief failure (network, 5xx, 408/425/429) is not: the page
 * says so (`unavailable`) and `refetch` tries again. A token the refresh already gave is kept, so a retry repeats
 * only the lookup that failed (work/BUGS.md 3, 6, 9).
 */
export function useRestoreSession() {
  // Signed in means both: the token and who it belongs to (the token comes first, then /providers/me).
  const provider = useSessionStore((s) => s.provider)
  const restored = useRef(false)

  const query = useQuery({
    queryKey: ['session', 'restore'],
    queryFn: async () => {
      // Signed out earlier without the server knowing: tell it now, and stay signed out either way.
      if (pendingSignOut.isSet()) {
        await endServerSession()
        return false
      }
      try {
        if (!restored.current) {
          const { accessToken } = await authService.restore()
          useSessionStore.getState().setAccessToken(accessToken)
          restored.current = true
        }
        // The refresh answer carries tokens only, so ask who this is with the new token.
        await identifyProvider()
        restored.current = false
        return true
      } catch (error) {
        if (!isFinalAnswer(error)) throw error
        restored.current = false
        useSessionStore.getState().signOut()
        return false
      }
    },
    enabled: provider === null,
    retry: false,
    staleTime: Infinity,
  })

  // Stays while trying again, so the page keeps its button.
  const unavailable = provider === null && loadFailed(query)
  return {
    signedIn: provider !== null,
    checking: provider === null && !unavailable && (query.isPending || query.isFetching),
    unavailable,
    isFetching: query.isFetching,
    refetch: query.refetch,
  }
}

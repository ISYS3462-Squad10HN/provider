import { useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { isFinalAnswer } from '@/shared/http/temporary'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { authService } from '../services/authService'

/**
 * Tries the refresh cookie once when there is no token in memory (e.g. after a reload), then asks who the token
 * belongs to. Only a refused refresh or lookup means signed out. A brief failure (network, 5xx, 408/425/429) is not: the page
 * says so (`unavailable`) and `retry` tries again. A token the refresh already gave is kept, so a retry repeats
 * only the lookup that failed (work/BUGS.md 3, 6, 9).
 */
export function useRestoreSession() {
  // Signed in means both: the token and who it belongs to (the token comes first, then /providers/me).
  const provider = useSessionStore((s) => s.provider)
  const signIn = useSessionStore((s) => s.signIn)
  const restored = useRef<string | null>(null)

  const query = useQuery({
    queryKey: ['session', 'restore'],
    queryFn: async () => {
      try {
        if (!restored.current) {
          restored.current = (await authService.restore()).accessToken
          // The refresh answer carries tokens only, so ask who this is with the new token.
          useSessionStore.getState().setAccessToken(restored.current)
        }
        const me = await authService.me()
        // The lookup may have refreshed the token again (a 401 on the way): keep the one that worked.
        const token = useSessionStore.getState().accessToken ?? restored.current
        signIn(token, { id: me.id, email: me.email, companyName: me.companyName })
        restored.current = null
        return true
      } catch (error) {
        if (!isFinalAnswer(error)) throw error
        restored.current = null
        useSessionStore.getState().signOut()
        return false
      }
    },
    enabled: provider === null,
    retry: false,
    staleTime: Infinity,
  })

  const unavailable = provider === null && query.isError
  return {
    signedIn: provider !== null,
    checking: provider === null && (query.isPending || query.isFetching),
    unavailable,
    retry: () => void query.refetch(),
  }
}

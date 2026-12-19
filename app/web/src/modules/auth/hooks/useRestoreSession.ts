import { useQuery } from '@tanstack/react-query'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { authService } from '../services/authService'

// Tries the refresh cookie once when there is no token in memory (e.g. after a reload).
export function useRestoreSession() {
  // Signed in means both: the token and who it belongs to (the token comes first, then /providers/me).
  const provider = useSessionStore((s) => s.provider)
  const signIn = useSessionStore((s) => s.signIn)

  const query = useQuery({
    queryKey: ['session', 'restore'],
    queryFn: async () => {
      try {
        const { accessToken } = await authService.restore()
        // The refresh answer carries tokens only, so ask who this is with the new token.
        useSessionStore.getState().setAccessToken(accessToken)
        const me = await authService.me()
        signIn(accessToken, { id: me.id, email: me.email, companyName: me.companyName })
        return true
      } catch {
        useSessionStore.getState().signOut()
        return false
      }
    },
    enabled: provider === null,
    retry: false,
    staleTime: Infinity,
  })

  return {
    signedIn: provider !== null,
    checking: provider === null && query.isPending,
  }
}

import { useQuery } from '@tanstack/react-query'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { authService } from '../services/authService'

// Tries the refresh cookie once when there is no token in memory (e.g. after a reload).
export function useRestoreSession() {
  const accessToken = useSessionStore((s) => s.accessToken)
  const signIn = useSessionStore((s) => s.signIn)

  const query = useQuery({
    queryKey: ['session', 'restore'],
    queryFn: async () => {
      try {
        const data = await authService.restore()
        signIn(data.accessToken, data.provider)
        return true
      } catch {
        return false
      }
    },
    enabled: accessToken === null,
    retry: false,
    staleTime: Infinity,
  })

  return {
    signedIn: accessToken !== null,
    checking: accessToken === null && query.isPending,
  }
}

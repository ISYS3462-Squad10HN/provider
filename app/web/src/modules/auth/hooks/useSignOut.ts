import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { authService } from '../services/authService'

export function useSignOut() {
  const signOut = useSessionStore((s) => s.signOut)
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  return async () => {
    try {
      await authService.signOut(useSessionStore.getState().accessToken)
    } finally {
      signOut()
      queryClient.clear()
      navigate('/sign-in', { replace: true })
    }
  }
}

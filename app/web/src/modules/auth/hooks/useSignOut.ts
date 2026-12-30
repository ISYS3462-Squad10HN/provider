import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { endServerSession } from './endServerSession'

/** Signs out here whatever the server answers; see `endServerSession` for when it can't be told. */
export function useSignOut() {
  const signOut = useSessionStore((s) => s.signOut)
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  return async () => {
    await endServerSession()
    signOut()
    queryClient.clear()
    navigate('/sign-in', { replace: true })
  }
}

import { useMutation } from '@tanstack/react-query'
import { HttpError } from '@/shared/http/httpClient'
import { isTemporary } from '@/shared/http/temporary'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { authService, type SignInRequest } from '../services/authService'

// Turns backend answers into messages the receptionist can act on.
// 503 comes from the login circuit breaker and must not look like a wrong password.
export function signInErrorMessage(error: unknown): string {
  if (error instanceof HttpError) {
    if (error.status === 401) return 'Email/phone or password is incorrect.'
    if (error.status === 403) return 'Please activate your account from the email we sent you.'
    if (error.status === 423) return 'Too many failed attempts. Try again in a minute.'
    if (error.status === 429) return 'Too many requests. Wait a moment and try again.'
    if (isTemporary(error))
      return 'Sign-in is temporarily unavailable. Your details weren’t checked, so this isn’t a wrong password. Try again in a minute.'
  }
  return 'Could not reach the server. Check your connection and try again.'
}

export function useSignIn() {
  const signIn = useSessionStore((s) => s.signIn)
  return useMutation({
    mutationFn: (request: SignInRequest) => authService.signIn(request),
    onSuccess: (data) => signIn(data.accessToken, data.provider),
  })
}

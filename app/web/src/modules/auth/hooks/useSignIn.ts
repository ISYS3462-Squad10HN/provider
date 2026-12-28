import { useMutation } from '@tanstack/react-query'
import { HttpError } from '@/shared/http/httpClient'
import { isTemporary } from '@/shared/http/temporary'
import { authService, type SignInRequest } from '../services/authService'
import { useFinishSignIn } from './useFinishSignIn'

// Turns backend answers into messages the receptionist can act on.
// 503 comes from the login circuit breaker and must not look like a wrong password.
export function signInErrorMessage(error: unknown): string {
  if (error instanceof HttpError) {
    // The service answers every refused sign-in the same way, a locked account too, so no one can tell
    // which emails have accounts (PP-LOGIN-U02). Say both possibilities.
    if (error.status === 401)
      return 'Email/phone or password is incorrect. After 5 wrong tries in a minute, sign-in is paused for 5 minutes.'
    if (error.status === 403) return 'Please activate your account from the email we sent you.'
    if (error.status === 423) return 'Too many failed attempts. Try again in a minute.'
    if (error.status === 429) return 'Too many requests. Wait a moment and try again.'
    if (isTemporary(error))
      return 'Sign-in is temporarily unavailable. Your details weren’t checked, so this isn’t a wrong password. Try again in a minute.'
  }
  return 'Could not reach the server. Check your connection and try again.'
}

export function useSignIn() {
  const finish = useFinishSignIn()
  return useMutation({
    mutationFn: async (request: SignInRequest) => finish(await authService.signIn(request)),
  })
}

import { useRef, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { authService, type AuthTokens, type SsoRegistration } from '../services/authService'

export const ssoKeys = {
  // The callback page and F-05 share it, so F-05 doesn't ask again. A sign-up ticket can be read many times;
  // a sign-in ticket is used up by the first read, so it is never fetched twice.
  exchange: (ticket: string) => ['auth', 'sso', ticket] as const,
  countries: ['auth', 'countries'] as const,
}

export function useSsoExchange(ticket: string) {
  return useQuery({
    queryKey: ssoKeys.exchange(ticket),
    queryFn: () => authService.ssoExchange(ticket),
    enabled: ticket !== '',
    retry: false,
    staleTime: Infinity,
    gcTime: Infinity,
    refetchOnWindowFocus: false,
  })
}

export function useCountries() {
  return useQuery({
    queryKey: ssoKeys.countries,
    queryFn: authService.countries,
    staleTime: Infinity,
  })
}

/** Keeps the access token, then asks who signed in: the Google answers carry tokens only. */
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

/**
 * F-05 in two steps: create the account (the ticket works once), then ask who signed in. The first step's tokens
 * are kept, so when only the second step fails (say a 503 from the profile service), trying again repeats only
 * that lookup and never sends the used ticket again. `accountCreated` tells the form the account exists.
 */
export function useCompleteSignUp() {
  const finish = useFinishSignIn()
  const registered = useRef<AuthTokens | null>(null)
  const [accountCreated, setAccountCreated] = useState(false)
  const mutation = useMutation({
    mutationFn: async (registration: SsoRegistration) => {
      if (!registered.current) {
        registered.current = await authService.ssoRegister(registration)
        setAccountCreated(true)
      }
      await finish(registered.current)
    },
  })
  return { ...mutation, accountCreated }
}

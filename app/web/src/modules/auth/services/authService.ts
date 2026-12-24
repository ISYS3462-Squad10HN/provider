import { API_BASE, urls } from '@/shared/config/urls'
import { httpClient } from '@/shared/http/httpClient'
import type { SignedInProvider } from '@/shared/stores/sessionStore'

export interface SignInRequest {
  // Email or phone number; the backend accepts either (PP-LOGIN-S01).
  identifier: string
  password: string
}

export interface SignInResponse {
  accessToken: string
  provider: SignedInProvider
}

/** What the account service answers after a Google sign-in or sign-up (AuthResponse in PR #89). */
export interface AuthTokens {
  accessToken: string
}

/** The sign-up fields Google may not give; the service lists the ones still needed. */
export type SsoField = 'email' | 'phone' | 'countryCode' | 'companyName' | 'address'

export type SsoExchange =
  | { status: 'AUTHENTICATED'; tokens: AuthTokens }
  | {
      status: 'REGISTRATION_REQUIRED'
      ticket: string
      missingFields: SsoField[]
      /** Null when Google didn't share one; then it is asked for. */
      email: string | null
      name: string | null
    }

export interface SsoRegistration {
  ticket: string
  /** Only when Google gave none. */
  email?: string
  /** E.164, e.g. "+819012345678". */
  phone: string
  countryCode: string
  companyName: string
  address: string
}

export interface Country {
  code: string
  name: string
}

export const authService = {
  signIn: (request: SignInRequest) => httpClient.post<SignInResponse>(urls.auth.login, request),

  signOut: () => httpClient.post<void>(urls.auth.logout),

  // Used after a page reload: the refresh cookie gives a new access token.
  restore: () => httpClient.post<SignInResponse>(urls.auth.refresh),

  googleSignInUrl: () =>
    // The sample backend can't stand in for Google's own pages, so a dev page does (like /dev/checkout).
    import.meta.env.VITE_MOCK_API === 'true' ? '/dev/google' : `${API_BASE}${urls.auth.google}`,

  /** Swaps the one-time ticket from the Google callback: signed in, or sign-up still needs fields (F-05). */
  ssoExchange: (ticket: string) => httpClient.post<SsoExchange>(urls.auth.ssoExchange, { ticket }),

  ssoRegister: (registration: SsoRegistration) =>
    httpClient.post<AuthTokens>(urls.auth.ssoRegister, registration),

  /** Who is signed in, for a sign-in that answers with tokens only. */
  me: () => httpClient.get<SignedInProvider>(urls.profile.me),

  countries: () => httpClient.get<Country[]>(urls.auth.countries),
}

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

export const authService = {
  signIn: (request: SignInRequest) => httpClient.post<SignInResponse>(urls.auth.login, request),

  signOut: () => httpClient.post<void>(urls.auth.logout),

  // Used after a page reload: the refresh cookie gives a new access token.
  restore: () => httpClient.post<SignInResponse>(urls.auth.refresh),

  googleSignInUrl: () => `${API_BASE}${urls.auth.google}`,
}

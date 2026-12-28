import { create } from 'zustand'

export interface SignedInProvider {
  id: string
  email: string
  companyName: string
}

interface SessionState {
  accessToken: string | null
  provider: SignedInProvider | null
  /** The session ran out by itself (S-03), not through Sign out. Cleared by the next sign-in. */
  expired: boolean
  signIn: (accessToken: string, provider: SignedInProvider) => void
  setAccessToken: (accessToken: string) => void
  signOut: () => void
  /** The refresh token was refused mid-session: sign out and say why on the sign-in page. */
  expire: () => void
}

// Kept in memory only. The refresh token lives in an HttpOnly cookie set by the gateway,
// so a page reload gets a new access token through the refresh call.
export const useSessionStore = create<SessionState>()((set) => ({
  accessToken: null,
  provider: null,
  expired: false,
  signIn: (accessToken, provider) => set({ accessToken, provider, expired: false }),
  setAccessToken: (accessToken) => set({ accessToken }),
  signOut: () => set({ accessToken: null, provider: null, expired: false }),
  expire: () => set({ accessToken: null, provider: null, expired: true }),
}))

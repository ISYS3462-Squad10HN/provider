import { create } from 'zustand'

export interface SignedInProvider {
  id: string
  email: string
  companyName: string
}

interface SessionState {
  accessToken: string | null
  provider: SignedInProvider | null
  signIn: (accessToken: string, provider: SignedInProvider) => void
  setAccessToken: (accessToken: string) => void
  signOut: () => void
}

// Kept in memory only. The refresh token lives in an HttpOnly cookie set by the gateway,
// so a page reload gets a new access token through the refresh call.
export const useSessionStore = create<SessionState>()((set) => ({
  accessToken: null,
  provider: null,
  signIn: (accessToken, provider) => set({ accessToken, provider }),
  setAccessToken: (accessToken) => set({ accessToken }),
  signOut: () => set({ accessToken: null, provider: null }),
}))

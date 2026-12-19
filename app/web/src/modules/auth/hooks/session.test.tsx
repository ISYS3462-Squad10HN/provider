import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HttpError } from '@/shared/http/httpClient'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { authService } from '../services/authService'
import { useRestoreSession } from './useRestoreSession'
import { signInErrorMessage, useSignIn } from './useSignIn'
import { useSignOut } from './useSignOut'

const me = { id: 'p-1', email: 'reception@sakurastay.jp', companyName: 'Sakura Stay' }

let client: QueryClient
function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={client}>
      <MemoryRouter>{children}</MemoryRouter>
    </QueryClientProvider>
  )
}

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  useSessionStore.getState().signOut()
})

describe('sign-in against the account service', () => {
  it('keeps the token, then asks who signed in', async () => {
    vi.spyOn(authService, 'signIn').mockResolvedValue({ accessToken: 'jwe-1' })
    vi.spyOn(authService, 'me').mockResolvedValue(me)
    const { result } = renderHook(() => useSignIn(), { wrapper })

    await act(() => result.current.mutateAsync({ identifier: me.email, password: 'x' }))
    expect(useSessionStore.getState()).toMatchObject({ accessToken: 'jwe-1', provider: me })
  })

  it('leaves nobody signed in when asking who signed in fails', async () => {
    vi.spyOn(authService, 'signIn').mockResolvedValue({ accessToken: 'jwe-1' })
    vi.spyOn(authService, 'me').mockRejectedValue(new HttpError(503, null))
    const { result } = renderHook(() => useSignIn(), { wrapper })

    await act(() =>
      result.current.mutateAsync({ identifier: me.email, password: 'x' }).catch(() => undefined),
    )
    expect(useSessionStore.getState()).toMatchObject({ accessToken: null, provider: null })
  })

  it('says a refused sign-in may be a pause after wrong tries (one answer for both)', () => {
    expect(signInErrorMessage(new HttpError(401, { detail: 'Invalid credentials' }))).toMatch(
      /incorrect.*paused for 5 minutes/,
    )
  })
})

describe('session after a reload', () => {
  it('gets a new token from the refresh, then who it belongs to', async () => {
    vi.spyOn(authService, 'restore').mockResolvedValue({ accessToken: 'jwe-2' })
    vi.spyOn(authService, 'me').mockResolvedValue(me)
    const { result } = renderHook(() => useRestoreSession(), { wrapper })

    expect(result.current.checking).toBe(true)
    await waitFor(() => expect(result.current.signedIn).toBe(true))
    expect(useSessionStore.getState().accessToken).toBe('jwe-2')
  })

  it('ends signed out, with no stray token, when the refresh is refused', async () => {
    vi.spyOn(authService, 'restore').mockRejectedValue(new HttpError(401, null))
    const { result } = renderHook(() => useRestoreSession(), { wrapper })

    await waitFor(() => expect(result.current.checking).toBe(false))
    expect(result.current.signedIn).toBe(false)
    expect(useSessionStore.getState()).toMatchObject({ accessToken: null, expired: false })
  })
})

describe('sign-out', () => {
  it('tells the service, then clears the session and every cached answer', async () => {
    useSessionStore.getState().signIn('jwe-3', me)
    client.setQueryData(['bookings', 'list'], ['RX-1'])
    const signOut = vi.spyOn(authService, 'signOut').mockResolvedValue(undefined)
    const { result } = renderHook(() => useSignOut(), { wrapper })

    await act(() => result.current())
    expect(signOut).toHaveBeenCalledWith('jwe-3')
    expect(useSessionStore.getState().provider).toBeNull()
    expect(client.getQueryData(['bookings', 'list'])).toBeUndefined()
  })

  it('still signs out here when the service can’t be reached', async () => {
    useSessionStore.getState().signIn('jwe-3', me)
    vi.spyOn(authService, 'signOut').mockRejectedValue(new HttpError(503, null))
    const { result } = renderHook(() => useSignOut(), { wrapper })

    await act(() => result.current().catch(() => undefined))
    expect(useSessionStore.getState().accessToken).toBeNull()
  })
})

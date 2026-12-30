import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HttpError } from '@/shared/http/httpClient'
import { pendingSignOut } from '@/shared/stores/pendingSignOut'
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
  pendingSignOut.clear()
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

  it('keeps the newer token when "who am I" needed a refresh', async () => {
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      })
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({ accessToken: 'jwe-1' })) // sign-in
      .mockResolvedValueOnce(json({}, 401)) // who am I: jwe-1 is refused
      .mockResolvedValueOnce(json({ accessToken: 'jwe-2' })) // refresh (HTTP client)
      .mockResolvedValueOnce(json(me)) // who am I, with jwe-2
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useSignIn(), { wrapper })

    await act(() => result.current.mutateAsync({ identifier: me.email, password: 'x' }))
    vi.unstubAllGlobals()
    const lastCall = fetchMock.mock.calls[3] as [string, RequestInit]
    expect(new Headers(lastCall[1].headers).get('Authorization')).toBe('Bearer jwe-2')
    expect(useSessionStore.getState()).toMatchObject({ accessToken: 'jwe-2', provider: me })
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

describe('session after a reload, when the account service has a brief outage', () => {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  afterEach(() => vi.unstubAllGlobals())

  it('restores through the refresh cookie: no body, the cookie goes along', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({ accessToken: 'jwe-2', tokenType: 'Bearer' })) // refresh
      .mockResolvedValueOnce(json(me)) // who am I
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useRestoreSession(), { wrapper })

    await waitFor(() => expect(result.current.signedIn).toBe(true))
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toMatch(/\/api\/auth\/refresh$/)
    expect(init).toMatchObject({ method: 'POST', credentials: 'include', body: undefined })
  })

  it('keeps the newer token when "who am I" needed another refresh', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({ accessToken: 'jwe-2' })) // refresh (restore)
      .mockResolvedValueOnce(json({}, 401)) // who am I: jwe-2 already ran out
      .mockResolvedValueOnce(json({ accessToken: 'jwe-3' })) // refresh (HTTP client)
      .mockResolvedValueOnce(json(me)) // who am I, with jwe-3
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useRestoreSession(), { wrapper })

    await waitFor(() => expect(result.current.signedIn).toBe(true))
    expect(useSessionStore.getState()).toMatchObject({ accessToken: 'jwe-3', provider: me })
    const lastCall = fetchMock.mock.calls[3] as [string, RequestInit]
    expect(new Headers(lastCall[1].headers).get('Authorization')).toBe('Bearer jwe-3')
  })

  it('stays "back in a moment", not signed out, when that second refresh is rate-limited', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({ accessToken: 'jwe-2' })) // refresh (restore)
      .mockResolvedValueOnce(json({}, 401)) // who am I
      .mockResolvedValueOnce(json({}, 429)) // refresh (HTTP client): rate-limited

    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useRestoreSession(), { wrapper })

    await waitFor(() => expect(result.current.unavailable).toBe(true))
    expect(result.current.signedIn).toBe(false)
    expect(useSessionStore.getState().expired).toBe(false)

    // Try again repeats only the lookup (no second restore refresh); this time it goes through.
    fetchMock.mockReset()
    fetchMock.mockResolvedValueOnce(json(me))
    act(() => void result.current.refetch())
    await waitFor(() => expect(result.current.signedIn).toBe(true))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/providers\/me$/)
    expect(useSessionStore.getState()).toMatchObject({ accessToken: 'jwe-2', provider: me })
  })

  it('keeps the token when only "who am I" fails, and retries just that', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({ accessToken: 'jwe-2' })) // refresh
      .mockResolvedValueOnce(json({}, 503)) // who am I
      .mockResolvedValueOnce(json(me)) // who am I, on Try again
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useRestoreSession(), { wrapper })

    await waitFor(() => expect(result.current.unavailable).toBe(true))
    expect(result.current.signedIn).toBe(false)
    expect(useSessionStore.getState().expired).toBe(false)

    act(() => void result.current.refetch())
    await waitFor(() => expect(result.current.signedIn).toBe(true))
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(
      fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/auth/refresh')),
    ).toHaveLength(1)
    expect(useSessionStore.getState()).toMatchObject({ accessToken: 'jwe-2', provider: me })
  })

  it('says the service is unavailable, not signed out, when the refresh is rate-limited (429)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({}, 429)))
    const { result } = renderHook(() => useRestoreSession(), { wrapper })

    await waitFor(() => expect(result.current.unavailable).toBe(true))
    expect(result.current.signedIn).toBe(false)
    expect(useSessionStore.getState().expired).toBe(false)
  })

  it('says the service is unavailable, not signed out, when the refresh itself fails briefly', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    const { result } = renderHook(() => useRestoreSession(), { wrapper })

    await waitFor(() => expect(result.current.unavailable).toBe(true))
    expect(result.current.signedIn).toBe(false)
  })
})

describe('sign-out', () => {
  it('tells the service, then clears the session and every cached answer', async () => {
    useSessionStore.getState().signIn('jwe-3', me)
    client.setQueryData(['bookings', 'list'], ['RX-1'])
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useSignOut(), { wrapper })

    await act(() => result.current())
    // The refresh token is an httpOnly cookie: no body, the cookie goes along, the access token is in the header.
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toMatch(/\/api\/auth\/logout$/)
    expect(init).toMatchObject({ method: 'POST', credentials: 'include', body: undefined })
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer jwe-3')
    expect(useSessionStore.getState().provider).toBeNull()
    expect(client.getQueryData(['bookings', 'list'])).toBeUndefined()
    vi.unstubAllGlobals()
  })

  it('signs out here when the service refuses (no refresh cookie left)', async () => {
    useSessionStore.getState().signIn('jwe-3', me)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 401 })))
    const { result } = renderHook(() => useSignOut(), { wrapper })

    await act(() => result.current().catch(() => undefined))
    expect(useSessionStore.getState().provider).toBeNull()
    vi.unstubAllGlobals()
  })

  it('still signs out here when the service can’t be reached', async () => {
    useSessionStore.getState().signIn('jwe-3', me)
    vi.spyOn(authService, 'signOut').mockRejectedValue(new HttpError(503, null))
    const { result } = renderHook(() => useSignOut(), { wrapper })

    await act(() => result.current().catch(() => undefined))
    expect(useSessionStore.getState().accessToken).toBeNull()
  })
})

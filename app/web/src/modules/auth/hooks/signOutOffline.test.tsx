import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { httpClient } from '@/shared/http/httpClient'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { useRestoreSession } from './useRestoreSession'
import { useSignIn } from './useSignIn'
import { useSignOut } from './useSignOut'

const me = { id: 'p-1', email: 'reception@sakurastay.jp', companyName: 'Sakura Stay' }
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

// The account service, with its refresh cookie: only a sign-out that arrives ends the session.
let cookie: boolean
let logout: (init?: RequestInit) => Promise<Response>
const calls: string[] = []
const arrives = async () => {
  cookie = false
  return new Response(null, { status: 204 })
}
const unavailable = async () => json({ detail: 'Unavailable' }, 503)
const unreachable = () => Promise.reject(new TypeError('Failed to fetch'))

function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>{children}</MemoryRouter>
    </QueryClientProvider>
  )
}

/** Signs out, then opens the app again in the same browser. */
async function signOutAndReopen() {
  const { result } = renderHook(() => useSignOut(), { wrapper })
  await act(() => result.current())
  expect(useSessionStore.getState()).toMatchObject({ accessToken: null, provider: null })
  cleanup()
  return reopen()
}

async function reopen() {
  calls.length = 0
  const { result } = renderHook(() => useRestoreSession(), { wrapper })
  await waitFor(() => expect(result.current.checking).toBe(false))
  return result.current
}

beforeEach(() => {
  localStorage.clear()
  cookie = true
  calls.length = 0
  useSessionStore.getState().signIn('token-1', me)
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>().mockImplementation(async (url, init) => {
      const path = String(url).replace('/api', '')
      calls.push(path)
      if (path === '/auth/logout') return logout(init)
      if (path === '/auth/login') {
        cookie = true
        return json({ accessToken: 'token-3' })
      }
      if (path === '/auth/refresh') return cookie ? json({ accessToken: 'token-2' }) : json({}, 401)
      if (path === '/providers/me') return json(me)
      return json({}, 401)
    }),
  )
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  localStorage.clear()
  useSessionStore.getState().signOut()
})

describe('sign-out when the account service can’t be told', () => {
  it.each([
    ['answers 503', unavailable],
    ['can’t be reached', unreachable],
  ])('stays signed out after opening the app again when it %s', async (_, answer) => {
    logout = answer
    expect(await signOutAndReopen()).toMatchObject({ signedIn: false, unavailable: false })
    expect(calls).toEqual(['/auth/logout'])
  })

  it('tells the service at the next visit, then works as usual', async () => {
    logout = unavailable
    await signOutAndReopen()
    cleanup()
    logout = arrives
    expect((await reopen()).signedIn).toBe(false)
    expect(calls).toEqual(['/auth/logout'])
    expect(cookie).toBe(false)
    cleanup()
    expect((await reopen()).signedIn).toBe(false)
    expect(calls).toEqual(['/auth/refresh'])
  })

  it('stops asking once the service says it doesn’t know the cookie', async () => {
    logout = async () => json({ detail: 'Invalid credentials' }, 401)
    cookie = false
    expect((await signOutAndReopen()).signedIn).toBe(false)
    expect(calls).toEqual(['/auth/logout'])
    cleanup()
    await reopen()
    expect(calls).toEqual(['/auth/refresh'])
  })

  it('never signs in the provider from another tab after a refused sign-out', async () => {
    // That provider's cookie replaced ours, so the service refuses our access token with it and keeps the cookie.
    logout = async (init) =>
      new Headers(init?.headers).has('Authorization')
        ? json({ detail: 'Invalid credentials' }, 401)
        : arrives()
    expect((await signOutAndReopen()).signedIn).toBe(false)
    expect(calls).toEqual(['/auth/logout'])
    expect(cookie).toBe(false)
  })

  it('stops waiting for a service that hangs', async () => {
    const timeout = new AbortController()
    vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timeout.signal)
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockImplementation(
        (_, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))
          }),
      ),
    )
    const { result } = renderHook(() => useSignOut(), { wrapper })
    const done = act(() => result.current())
    timeout.abort()
    await done
    expect(useSessionStore.getState().provider).toBeNull()
    vi.restoreAllMocks()
  })

  it('keeps the next sign-in after a reload', async () => {
    logout = unavailable
    await signOutAndReopen()
    cleanup()
    const { result } = renderHook(() => useSignIn(), { wrapper })
    await act(() => result.current.mutateAsync({ identifier: me.email, password: 'x' }))
    useSessionStore.getState().signOut() // a reload empties the store
    cleanup()
    expect((await reopen()).signedIn).toBe(true)
  })

  it('doesn’t let another open tab keep the session going', async () => {
    logout = unavailable
    const { result } = renderHook(() => useSignOut(), { wrapper })
    await act(() => result.current())
    useSessionStore.getState().signIn('token-1', me) // the other tab, whose token has now expired

    await expect(httpClient.get('/bookings')).rejects.toMatchObject({ status: 401 })
    expect(calls).not.toContain('/auth/refresh')
    expect(useSessionStore.getState().provider).toBeNull()
  })
})

it('uses the refresh cookie as usual when nobody signed out', async () => {
  useSessionStore.getState().signOut()
  expect((await reopen()).signedIn).toBe(true)
})

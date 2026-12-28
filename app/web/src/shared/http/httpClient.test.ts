import { afterEach, describe, expect, it, vi } from 'vitest'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { httpClient } from './httpClient'

const reply = (status: number) => new Response(null, { status })

afterEach(() => {
  vi.unstubAllGlobals()
  useSessionStore.getState().signOut()
})

describe('httpClient when the refresh is refused', () => {
  it('marks the session as run out, so sign-in can say why (S-03)', async () => {
    useSessionStore
      .getState()
      .signIn('old-token', { id: 'p-1', email: 'a@b.jp', companyName: 'Sakura' })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply(401)))

    await expect(httpClient.get('/bookings')).rejects.toMatchObject({ status: 401 })
    expect(useSessionStore.getState()).toMatchObject({
      accessToken: null,
      provider: null,
      expired: true,
    })
  })

  it('does not call it run out when nobody was signed in', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply(401)))

    await expect(httpClient.get('/bookings')).rejects.toMatchObject({ status: 401 })
    expect(useSessionStore.getState().expired).toBe(false)
  })

  it('clears it at the next sign-in', () => {
    useSessionStore.getState().expire()
    useSessionStore.getState().signIn('new', { id: 'p-1', email: 'a@b.jp', companyName: 'Sakura' })
    expect(useSessionStore.getState().expired).toBe(false)
  })
})

describe('httpClient and the /auth/ calls', () => {
  it('sends them without the access token, which may have expired, but signs out with it', async () => {
    useSessionStore
      .getState()
      .signIn('old-token', { id: 'p-1', email: 'a@b.jp', companyName: 'Sakura' })
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => reply(204))
    vi.stubGlobal('fetch', fetchMock)

    await httpClient.get('/auth/countries')
    await httpClient.post('/auth/login', {})
    await httpClient.post('/auth/logout')
    await httpClient.get('/providers/me')

    const sent = fetchMock.mock.calls.map(([url, init]) => [
      url,
      new Headers(init?.headers).get('Authorization'),
    ])
    expect(sent).toEqual([
      ['/api/auth/countries', null],
      ['/api/auth/login', null],
      ['/api/auth/logout', 'Bearer old-token'],
      ['/api/providers/me', 'Bearer old-token'],
    ])
  })
})

describe('httpClient when the refresh fails for a moment', () => {
  const signIn = () =>
    useSessionStore
      .getState()
      .signIn('old-token', { id: 'p-1', email: 'a@b.jp', companyName: 'Sakura' })

  // A rate-limited (429) or unavailable (503) refresh, or no answer at all, says nothing about the session.
  const failures = [
    { what: 'rate-limited (429)', refresh: () => Promise.resolve(reply(429)), status: 429 },
    { what: 'unavailable (503)', refresh: () => Promise.resolve(reply(503)), status: 503 },
    {
      what: 'unreachable',
      refresh: () => Promise.reject(new TypeError('Failed to fetch')),
      status: undefined,
    },
  ]

  for (const { what, refresh, status } of failures)
    it(`reports the refresh failure, not the 401, and keeps the session when the refresh is ${what}`, async () => {
      signIn()
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(reply(401)) // the request, with a token that ran out
        .mockImplementationOnce(refresh) // the refresh
      vi.stubGlobal('fetch', fetchMock)

      const failure = await httpClient.get('/bookings').catch((error: unknown) => error)
      if (status) expect(failure).toMatchObject({ status })
      else expect(failure).toBeInstanceOf(TypeError)
      expect(fetchMock).toHaveBeenCalledTimes(2)
      expect(useSessionStore.getState()).toMatchObject({
        accessToken: 'old-token',
        expired: false,
      })
      expect(useSessionStore.getState().provider?.id).toBe('p-1')
    })
})

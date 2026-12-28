import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { httpClient, SessionChangedError } from './httpClient'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const signInAs = (id: string) =>
  useSessionStore
    .getState()
    .signIn(`token-${id}`, { id, email: `${id}@example.jp`, companyName: id })

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
  signInAs('p-1')
})
afterEach(() => {
  vi.unstubAllGlobals()
  useSessionStore.getState().signOut()
})

describe('httpClient asProvider', () => {
  it('sends the request while the same provider is signed in', async () => {
    fetchMock.mockResolvedValue(json({ ok: true }))
    await expect(httpClient.put('/x', {}, { asProvider: 'p-1' })).resolves.toEqual({ ok: true })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('does not send it after that provider signed out or another one signed in', async () => {
    useSessionStore.getState().signOut()
    await expect(httpClient.put('/x', {}, { asProvider: 'p-1' })).rejects.toBeInstanceOf(
      SessionChangedError,
    )
    signInAs('p-2')
    await expect(httpClient.delete('/x', { asProvider: 'p-1' })).rejects.toBeInstanceOf(
      SessionChangedError,
    )
    await expect(httpClient.post('/x', {}, { asProvider: null })).rejects.toBeInstanceOf(
      SessionChangedError,
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('does not resend after a token refresh if the provider changed meanwhile', async () => {
    fetchMock.mockResolvedValueOnce(json({}, 401)).mockImplementationOnce(async () => {
      // The refresh answers for someone else (another tab signed in as p-2).
      signInAs('p-2')
      return json({ accessToken: 'token-p-2' })
    })
    await expect(httpClient.put('/x', {}, { asProvider: 'p-1' })).rejects.toBeInstanceOf(
      SessionChangedError,
    )
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('ties every write to whoever started it, even without asProvider', async () => {
    fetchMock.mockResolvedValueOnce(json({}, 401)).mockImplementationOnce(async () => {
      signInAs('p-2')
      return json({ accessToken: 'token-p-2' })
    })
    // Approve, cancel, archive and other one-request writes: not resent for p-2 after the refresh.
    await expect(httpClient.post('/bookings/b-1/approve')).rejects.toBeInstanceOf(
      SessionChangedError,
    )
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('still sends sign-in and sign-up calls when nobody is signed in', async () => {
    useSessionStore.getState().signOut()
    fetchMock.mockResolvedValue(json({ accessToken: 't' }))
    await expect(httpClient.post('/auth/login', {})).resolves.toEqual({ accessToken: 't' })
  })

  it('leaves reads without asProvider as they were', async () => {
    useSessionStore.getState().signOut()
    fetchMock.mockResolvedValue(json([]))
    await expect(httpClient.get('/x')).resolves.toEqual([])
  })
})

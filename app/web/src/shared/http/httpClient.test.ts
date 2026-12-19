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

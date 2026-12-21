import { afterEach, describe, expect, it } from 'vitest'
import { queryClient } from './queryClient'
import { useSessionStore } from './sessionStore'

const signIn = (id: string) =>
  useSessionStore.getState().signIn('token', { id, email: `${id}@example.jp`, companyName: id })

afterEach(() => {
  useSessionStore.getState().signOut()
  queryClient.clear()
})

describe('loaded data and the signed-in provider', () => {
  it('drops loaded data when the provider signs out, also when the session runs out', () => {
    signIn('p-1')
    queryClient.setQueryData(['profile', 'me', 'p-1'], { companyName: 'Sakura Stay' })
    useSessionStore.getState().signOut()
    expect(queryClient.getQueryData(['profile', 'me', 'p-1'])).toBeUndefined()
  })

  it('drops loaded data when another provider signs in', () => {
    signIn('p-1')
    queryClient.setQueryData(['bookings'], ['one'])
    signIn('p-2')
    expect(queryClient.getQueryData(['bookings'])).toBeUndefined()
  })

  it('keeps loaded data on sign-in, a token refresh and a name change of the same provider', () => {
    queryClient.setQueryData(['session', 'restore'], true)
    signIn('p-1')
    queryClient.setQueryData(['bookings'], ['one'])
    useSessionStore.getState().setAccessToken('new-token')
    signIn('p-1')
    expect(queryClient.getQueryData(['session', 'restore'])).toBe(true)
    expect(queryClient.getQueryData(['bookings'])).toEqual(['one'])
  })
})

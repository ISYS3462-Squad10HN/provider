import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { Failure, OFFLINE, signIn, stubServer } from '@/test/screen'
import { useSignOut } from './useSignOut'

afterEach(() => {
  vi.unstubAllGlobals()
  useSessionStore.getState().signOut()
})

describe('useSignOut', () => {
  it.each([
    ['works', undefined],
    ['gets 503', new Failure(503)],
    ['never arrives', OFFLINE],
  ])('leaves no session or loaded data behind when the request %s', async (_, answer) => {
    signIn()
    stubServer({ 'POST /auth/logout': answer })
    const client = new QueryClient()
    client.setQueryData(['bookings'], ['one'])
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        <MemoryRouter>{children}</MemoryRouter>
      </QueryClientProvider>
    )
    const { result } = renderHook(() => useSignOut(), { wrapper })
    await act(() => result.current().catch(() => {}))

    expect(useSessionStore.getState()).toMatchObject({ accessToken: null, provider: null })
    expect(client.getQueryData(['bookings'])).toBeUndefined()
  })
})

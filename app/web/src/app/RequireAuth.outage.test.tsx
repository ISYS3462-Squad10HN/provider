import { cleanup, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { Failure, OFFLINE, press, renderScreen, stubServer } from '@/test/screen'
import { RequireAuth } from './RequireAuth'

const REFRESH = 'POST /auth/refresh'
const routes = [
  { element: <RequireAuth />, children: [{ path: '/branches', element: <p>branches page</p> }] },
  { path: '/sign-in', element: <p>sign-in page</p> },
]

beforeEach(() => useSessionStore.getState().signOut())
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  useSessionStore.getState().signOut()
})

it.each([
  ['unavailable (503)', new Failure(503)],
  ['rate-limited (429)', new Failure(429)],
  ['unreachable', OFFLINE],
])(
  'says "Back in a moment" after a reload while the account service is %s, then opens the same page',
  async (_, failure) => {
    const server = stubServer({
      [REFRESH]: failure,
      'GET /providers/me': { id: 'p-1', email: 'a@b.jp', companyName: 'Sakura Stay' },
    })
    const { router } = renderScreen(routes, '/branches?city=kyoto')
    expect(await screen.findByText('Back in a moment')).toBeTruthy()
    expect(router.state.location.pathname).toBe('/branches')

    server.answer(REFRESH, { accessToken: 'token-1' })
    press('Try again')
    expect(await screen.findByText('branches page')).toBeTruthy()
    expect(router.state.location.search).toBe('?city=kyoto')
  },
)

it('goes to sign-in when the service says the session is over', async () => {
  stubServer({ [REFRESH]: new Failure(401) })
  renderScreen(routes, '/branches')
  expect(await screen.findByText('sign-in page')).toBeTruthy()
})

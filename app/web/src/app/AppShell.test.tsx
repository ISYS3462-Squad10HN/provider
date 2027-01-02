import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addDays, marketToday } from '@/shared/day'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { Failure, press, renderScreen, signIn, stubServer } from '@/test/screen'
import { AppShell } from './AppShell'

const COUNTS = 'GET /bookings/counts'
const NETWORK = 'GET /subscriptions/partner-network'
const inDays = (n: number) => addDays(marketToday(), n)

function open(path = '/bookings', answers: Record<string, unknown> = {}) {
  const server = stubServer({
    [COUNTS]: { PENDING: 3 },
    [NETWORK]: { active: false, status: 'NONE', endsAt: null },
    'GET /providers/me': { id: 'p-1', logoUrl: null },
    'POST /auth/logout': undefined,
    ...answers,
  })
  const { router } = renderScreen(
    [
      { path: '/sign-in', element: <p>sign-in page</p> },
      { element: <AppShell />, children: [{ path: '*', element: <p>page</p> }] },
    ],
    path,
  )
  return { server, router }
}
/** Waits for the answer and for the screen to show it, before checking that something is not there. */
async function answered(server: ReturnType<typeof stubServer>, call: string) {
  await waitFor(() => expect(server.calls(call)).toHaveLength(1))
  await act(() => new Promise((done) => setTimeout(done, 50)))
}
const bookingsLink = () =>
  within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: /Bookings/ })

beforeEach(() => signIn())
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  useSessionStore.getState().signOut()
})

describe('AppShell', () => {
  it('counts the bookings waiting for a decision in the menu, up to 99+', async () => {
    open()
    await waitFor(() => expect(bookingsLink().textContent).toContain('3 waiting'))
    cleanup()
    open('/bookings', { [COUNTS]: { PENDING: 120 } })
    await waitFor(() => expect(bookingsLink().textContent).toContain('99+ waiting'))
  })

  it('shows no number when nothing waits or it can’t be loaded', async () => {
    const { server } = open('/bookings', { [COUNTS]: new Failure(503) })
    await answered(server, COUNTS)
    expect(bookingsLink().textContent).toBe('Bookings')
  })

  it('reminds on every page but Partner network when the subscription ends within 30 days', async () => {
    const ending = { [NETWORK]: { active: true, status: 'ACTIVE', endsAt: inDays(12) } }
    open('/branches', ending)
    expect(await screen.findByText('Partner network ends in 12 days')).toBeTruthy()
    cleanup()
    const { server } = open('/subscription', ending)
    await answered(server, NETWORK)
    expect(screen.queryByText(/Partner network ends/)).toBeNull()
  })

  it('says "ends today" on the last paid day', async () => {
    open('/branches', { [NETWORK]: { active: true, status: 'ACTIVE', endsAt: inDays(0) } })
    expect(await screen.findByText('Partner network ends today')).toBeTruthy()
  })

  it('doesn’t remind 31 days before', async () => {
    const { server } = open('/branches', {
      [NETWORK]: { active: true, status: 'ACTIVE', endsAt: inDays(31) },
    })
    await answered(server, NETWORK)
    expect(screen.queryByText(/Partner network ends/)).toBeNull()
  })

  it('closes the phone menu after moving to another page', async () => {
    const { router } = open()
    press('Menu')
    expect(screen.getAllByRole('navigation', { name: 'Main' })).toHaveLength(2)
    fireEvent.click(screen.getAllByRole('link', { name: /Branches/ })[1])
    await waitFor(() => expect(router.state.location.pathname).toBe('/branches'))
    expect(screen.getAllByRole('navigation', { name: 'Main' })).toHaveLength(1)
  })
})

describe('where a page starts', () => {
  const scrollTo = vi.fn()
  const go = (router: ReturnType<typeof open>['router'], to: string | -1) =>
    act(() => (to === -1 ? router.navigate(-1) : router.navigate(to)))
  beforeEach(() => {
    scrollTo.mockClear()
    vi.stubGlobal('scrollTo', scrollTo)
  })

  it('opens every page at its top, however far the last one was scrolled', async () => {
    const { router } = open('/branches')
    expect(scrollTo).not.toHaveBeenCalled()
    await go(router, '/discounts')
    await go(router, '/branches/br-1')
    await go(router, '/branches/br-1/rooms/new')
    expect(scrollTo.mock.calls).toEqual([
      [0, 0],
      [0, 0],
      [0, 0],
    ])
  })

  it('leaves the place alone on Back, for a panel beside its list, and for a new filter', async () => {
    const { router } = open('/bookings')
    await go(router, '/bookings/bkg-1')
    await go(router, '/bookings?tab=CONFIRMED')
    expect(scrollTo).not.toHaveBeenCalled()
    await go(router, '/discounts/dp-1')
    expect(scrollTo).toHaveBeenCalledTimes(1)
    await go(router, -1)
    expect(scrollTo).toHaveBeenCalledTimes(1)
  })
})

describe('account menu', () => {
  it('closes on Esc and gives the focus back, and on a click outside', () => {
    open()
    const button = screen.getByRole('button', { name: 'Account: Sakura Stay' })
    fireEvent.click(button)
    expect(screen.getByText('reception@sakurastay.jp')).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByText('reception@sakurastay.jp')).toBeNull()
    expect(document.activeElement).toBe(button)

    fireEvent.click(button)
    fireEvent.pointerDown(document.body)
    expect(screen.queryByText('reception@sakurastay.jp')).toBeNull()
  })

  it('signs out on the server and here', async () => {
    const { server } = open()
    press('Account: Sakura Stay')
    press('Sign out')
    expect(await screen.findByText('sign-in page')).toBeTruthy()
    expect(server.calls('POST /auth/logout')).toHaveLength(1)
    expect(useSessionStore.getState()).toMatchObject({ accessToken: null, provider: null })
  })
})

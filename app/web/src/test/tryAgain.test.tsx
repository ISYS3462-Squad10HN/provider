// Every page that can fail to load: Try again must stay on screen, busy, until the answer comes. When it goes away,
// the keyboard focus goes with it.
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import type { RouteObject } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { RequireAuth } from '@/app/RequireAuth'
import { CompleteSignUpForm, GoogleCallback } from '@/modules/auth'
import { BookingWorkflowPage } from '@/modules/bookings/ui/BookingWorkflowPage'
import { BranchDetailScreen } from '@/modules/catalogue/ui/BranchDetailScreen'
import { BranchesScreen } from '@/modules/catalogue/ui/BranchesScreen'
import { ProviderRoomsScreen } from '@/modules/catalogue/ui/ProviderRoomsScreen'
import { NewRoomForm, RoomForm } from '@/modules/catalogue/ui/RoomForm'
import { RoomSearchScreen } from '@/modules/catalogue/ui/RoomSearchScreen'
import { DiscountsScreen } from '@/modules/discounts/ui/DiscountsScreen'
import { ProfileScreen } from '@/modules/profile/ui/ProfileScreen'
import { RatingsScreen } from '@/modules/ratings/ui/RatingsScreen'
import { PartnerNetworkSummary } from '@/modules/subscription'
import { SubscriptionScreen } from '@/modules/subscription/ui/SubscriptionScreen'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { gardenDouble, oneBranch, onePolicy } from './catalogue'
import { Failure, renderScreen, signIn, stubServer } from './screen'

type Answer = Failure | Promise<never> | object

/** The same answer for every address, except the ones a page needs to get that far. */
function answerAll(answer: () => Answer, known: Record<string, object>) {
  stubServer(
    new Proxy({} as Record<string, unknown>, {
      has: () => true,
      get: (_, call: string) => known[call] ?? answer,
    }),
  )
}

const day = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)
const stay = `city=JP-KYO&checkIn=${day(7)}&checkOut=${day(9)}&guests=2`
const cities = {
  'GET /catalogue/JP/markets': [{ cityCode: 'JP-KYO', cityName: 'Kyoto' }],
  'GET /catalogue/KR/markets': [{ cityCode: 'KR-SEL', cityName: 'Seoul' }],
}

const room = { ...oneBranch, 'GET /catalogue/JP/rooms/rm-1': gardenDouble } as Record<
  string,
  object
>

const pages: [string, RouteObject, string, Record<string, object>?][] = [
  ['Branches', { path: '/branches', element: <BranchesScreen /> }, '/branches'],
  ['Branch', { path: '/branches/:branchId', element: <BranchDetailScreen /> }, '/branches/b-1'],
  ['Room', { path: '/b/:branchId/:roomId', element: <RoomForm /> }, '/b/b-1/r-1'],
  ['New room', { path: '/b/:branchId/new', element: <NewRoomForm /> }, '/b/b-1/new'],
  [
    'Room packages',
    { path: '/b/:branchId/:roomId', element: <RoomForm /> },
    '/b/br-1/rm-1',
    { ...room, 'GET /subscriptions/partner-network': { active: true } },
  ],
  [
    'Room sharing',
    { path: '/b/:branchId/:roomId', element: <RoomForm /> },
    '/b/br-1/rm-1',
    { ...room, ...(onePolicy as Record<string, object>) },
  ],
  ['Cities', { path: '/room-search', element: <RoomSearchScreen /> }, '/room-search'],
  ['Room search', { path: '/s', element: <RoomSearchScreen /> }, `/s?${stay}`, cities],
  ['Provider', { path: '/p/:providerId', element: <ProviderRoomsScreen /> }, `/p/x?${stay}`],
  ['Discounts', { path: '/discounts', element: <DiscountsScreen /> }, '/discounts'],
  ['Bookings', { path: '/bookings', element: <BookingWorkflowPage /> }, '/bookings'],
  [
    'Booking',
    { path: '/bookings/:bookingId', element: <BookingWorkflowPage /> },
    '/bookings/bk-1',
    { 'GET /bookings': { items: [], nextCursor: null }, 'GET /bookings/counts': {} },
  ],
  ['Profile', { path: '/profile', element: <ProfileScreen /> }, '/profile'],
  [
    'Ratings',
    { path: '/ratings', element: <RatingsScreen /> },
    '/ratings',
    { 'GET /search/providers/p-1/comments': { items: [], nextCursor: null } },
  ],
  ['Partner network', { path: '/subscription', element: <SubscriptionScreen /> }, '/subscription'],
  ['Partner status', { path: '/x', element: <PartnerNetworkSummary /> }, '/x'],
]

beforeEach(() => signIn())
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  useSessionStore.getState().signOut()
})

async function staysWhileTrying(
  open: () => unknown,
  known: Record<string, object>,
  status: number,
) {
  let answer: () => Answer = () => new Failure(status)
  answerAll(() => answer(), known)
  open()
  const [button] = await screen.findAllByRole('button', { name: 'Try again' })
  button.focus()

  answer = () => new Promise<never>(() => {})
  fireEvent.click(button)
  await waitFor(() => expect(button.getAttribute('aria-busy')).toBe('true'))
  await act(async () => {})
  expect(button.isConnected).toBe(true)
  expect(document.activeElement).toBe(button)
}

it.each(pages.flatMap((page) => [500, 503].map((status) => [page[0], status, page] as const)))(
  '%s keeps Try again on screen after a %i',
  (_, status, [, route, path, known = {}]) =>
    staysWhileTrying(() => renderScreen([route], path), known, status),
)

it('the session check keeps it', () => {
  useSessionStore.getState().signOut()
  const routes = [{ element: <RequireAuth />, children: [{ path: '/x', element: <p>page</p> }] }]
  return staysWhileTrying(() => renderScreen(routes, '/x'), {}, 503)
})

it.each([
  ['Google sign-in', GoogleCallback, {}],
  [
    'Google sign-in, asking who signed in,',
    GoogleCallback,
    {
      'POST /auth/sso/exchange': { status: 'AUTHENTICATED', tokens: { accessToken: 'jwe-1' } },
    },
  ],
  ['Google sign-up', CompleteSignUpForm, {}],
])('%s keeps it', (_, Page, known) => {
  useSessionStore.getState().signOut()
  return staysWhileTrying(
    () => renderScreen([{ path: '/g', element: <Page /> }], '/g?ticket=t-1'),
    known as Record<string, object>,
    503,
  )
})

// Without internet the browser itself says it is offline. TanStack Query then waits for the connection unless it is
// told not to, so these tests use the app's own query client and switch the browser's state.
import { onlineManager, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { BookingWorkflowPage } from '@/modules/bookings'
import { SubscriptionScreen } from '@/modules/subscription'
import { queryClient } from '@/shared/stores/queryClient'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { OFFLINE, signIn, stubServer } from './screen'

const defaults = queryClient.getDefaultOptions()

const internet = (on: boolean) => act(async () => onlineManager.setOnline(on))

function open(path: string, element: React.ReactNode) {
  // The app's settings, but its two retries without the seconds in between.
  queryClient.setDefaultOptions({
    ...defaults,
    queries: { ...defaults.queries, retryDelay: 1 },
  })
  signIn()
  const router = createMemoryRouter([{ path, element }], { initialEntries: [path] })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

afterEach(async () => {
  await internet(true)
  cleanup()
  queryClient.clear()
  queryClient.setDefaultOptions(defaults)
  useSessionStore.getState().signOut()
  vi.unstubAllGlobals()
})

const SUBSCRIPTION = 'GET /subscriptions/partner-network'
const CHECKOUT = 'POST /subscriptions/partner-network/checkout'
const notSubscribed = {
  status: 'NONE',
  active: false,
  startedAt: null,
  endsAt: null,
  annualFee: 200,
  currency: 'USD',
  renewFrom: null,
}

it('says the page didn’t load, and loads it by itself when the connection is back', async () => {
  const server = stubServer({
    [SUBSCRIPTION]: OFFLINE,
    'GET /subscriptions/partner-network/payments': [],
  })
  await internet(false)
  open('/subscription', <SubscriptionScreen />)
  expect((await screen.findAllByRole('button', { name: 'Try again' })).length).toBeGreaterThan(0)

  server.answer(SUBSCRIPTION, notSubscribed)
  await internet(true)
  expect(await screen.findByRole('button', { name: /subscribe/i })).toBeTruthy()
})

it('says a button didn’t work, and doesn’t send the request later', async () => {
  const server = stubServer({
    [SUBSCRIPTION]: notSubscribed,
    'GET /subscriptions/partner-network/payments': [],
    [CHECKOUT]: OFFLINE,
  })
  open('/subscription', <SubscriptionScreen />)
  const subscribe = await screen.findByRole('button', { name: /subscribe/i })
  await internet(false)
  fireEvent.click(subscribe)
  expect(await screen.findByText(/Nothing was charged; try again/)).toBeTruthy()
  await waitFor(() => expect(subscribe.getAttribute('aria-busy')).toBeNull())

  await internet(true)
  await new Promise((resolve) => setTimeout(resolve, 50))
  expect(server.calls(CHECKOUT)).toHaveLength(1)
})

it('says a list didn’t load', async () => {
  stubServer({ 'GET /bookings': OFFLINE, 'GET /bookings/counts': OFFLINE })
  await internet(false)
  open('/bookings', <BookingWorkflowPage />)
  expect((await screen.findAllByRole('button', { name: 'Try again' })).length).toBeGreaterThan(0)
})

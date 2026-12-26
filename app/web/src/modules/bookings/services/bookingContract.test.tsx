import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PagedTable } from '@/headless/PagedTable'
import type { Page } from '@/shared/http/httpClient'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { useBooking } from '../hooks/useBooking'
import { useBookingActions } from '../hooks/useBookingActions'
import { useBookingCounts } from '../hooks/useBookingCounts'
import { bookingKeys, useBookingList } from '../hooks/useBookingList'
import { bookingService, type Booking, type BookingCounts } from './bookingService'

// Fixtures for the Provider browser REST routes. Only fetch is stubbed, so these exercise the
// real URL, HTTP client and Booking adapter. Live gateway and partner contracts are verified separately.
const pending = {
  id: 'bk-osaka+01',
  guestName: 'Aiko Tanaka',
  guestEmail: 'aiko@example.test',
  premiumMember: false,
  branchId: 'osaka',
  branchName: 'Osaka',
  roomName: 'Single room',
  roomPhotoUrl: null,
  roomCount: 1,
  checkIn: '2027-01-02',
  checkOut: '2027-01-03',
  adults: 1,
  children: 0,
  status: 'PENDING',
  cancelledBy: null,
  decidedAt: null,
  archived: false,
  paymentStatus: 'HELD',
  refundFailureReason: null,
  nightlyPrice: 12_000,
  discount: null,
  totalPrice: 12_000,
  currency: 'JPY',
  createdAt: '2026-12-15T01:00:00Z',
  history: [],
} satisfies Booking

const filter = { tab: 'PENDING', search: 'Aiko +', branchId: 'osaka' } as const
const detailPath = '/api/bookings/bk-osaka%2B01'
const approvalTime = '2026-12-15T02:00:00Z'
const pendingCounts = {
  PENDING: 1,
  CONFIRMED: 0,
  CANCELLED: 0,
  ARCHIVED: 0,
} satisfies BookingCounts
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

let client: QueryClient
let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>

function Providers({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

function PendingBookings() {
  const list = useBookingList(filter)
  return (
    <PagedTable
      {...list}
      label="Bookings"
      columns={[{ id: 'guest', header: 'Guest', cell: (row) => row.guestName }]}
      getRowKey={(row) => row.id}
    />
  )
}

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  fetchMock = vi.fn<typeof fetch>()
  vi.stubGlobal('fetch', fetchMock)
  useSessionStore.getState().signIn('booking-fixture-token', {
    id: 'provider-1',
    email: 'reception@example.test',
    companyName: 'Sample Stay',
  })
})

afterEach(() => {
  cleanup()
  client.clear()
  useSessionStore.getState().signOut()
  vi.unstubAllGlobals()
})

describe('Booking browser REST contract', () => {
  it('keeps the first page visible and retries the same encoded cursor after a 503', async () => {
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe() {}
        disconnect() {}
      },
    )
    const cursor = 'page+/= 2'
    const older = { ...pending, id: 'bk-osaka-02', guestName: 'Aiko Sato' }
    const firstPage = { items: [pending], nextCursor: cursor } satisfies Page<Booking>
    const lastPage = { items: [older], nextCursor: null } satisfies Page<Booking>
    fetchMock
      .mockResolvedValueOnce(json(firstPage))
      .mockResolvedValueOnce(json({ message: 'Try again' }, 503))
      .mockResolvedValueOnce(json(lastPage))

    render(<PendingBookings />, { wrapper: Providers })

    await screen.findByText(pending.guestName)
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }))
    await screen.findByText(/Couldn’t load more bookings/)
    expect(screen.getByText(pending.guestName)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await screen.findByText(older.guestName)
    expect(screen.getByText(pending.guestName)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull()

    expect(fetchMock).toHaveBeenCalledTimes(3)
    const [firstUrl, failedUrl, retriedUrl] = fetchMock.mock.calls.map(([input, init]) => {
      expect(init).toMatchObject({ method: 'GET', credentials: 'include' })
      expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer booking-fixture-token')
      const url = new URL(String(input), 'https://provider.example.test')
      expect(url.pathname).toBe('/api/bookings')
      expect(url.searchParams.get('tab')).toBe('PENDING')
      expect(url.searchParams.get('q')).toBe('Aiko +')
      expect(url.searchParams.get('branchId')).toBe('osaka')
      return url
    })
    expect(firstUrl.searchParams.has('cursor')).toBe(false)
    expect(failedUrl.searchParams.get('cursor')).toBe(cursor)
    expect(retriedUrl.href).toBe(failedUrl.href)
  })

  it('reloads the pending list, counts and detail after the server returns an approval conflict', async () => {
    const confirmed = { ...pending, status: 'CONFIRMED', decidedAt: approvalTime } satisfies Booking
    const updatedCounts = { ...pendingCounts, PENDING: 0, CONFIRMED: 1 } satisfies BookingCounts
    let wasApproved = false
    fetchMock.mockImplementation(async (input) => {
      const path = String(input).split('?')[0]
      switch (path) {
        case `${detailPath}/approval`:
          wasApproved = true
          return json({ message: 'The booking was already approved.' }, 409)
        case detailPath:
          return json(wasApproved ? confirmed : pending)
        case '/api/bookings/counts':
          return json(wasApproved ? updatedCounts : pendingCounts)
        case '/api/bookings':
          return json({
            items: wasApproved ? [] : [pending],
            nextCursor: null,
          } satisfies Page<Booking>)
        default:
          throw new Error(`Unexpected Booking request: ${path}`)
      }
    })

    const { result } = renderHook(
      () => ({
        list: useQuery({
          queryKey: bookingKeys.list(filter),
          queryFn: () => bookingService.list(filter, null),
        }),
        counts: useBookingCounts(filter.branchId),
        detail: useBooking(pending.id),
        run: useBookingActions(),
      }),
      { wrapper: Providers },
    )

    await waitFor(() => {
      expect(result.current.list.data?.items).toEqual([pending])
      expect(result.current.counts.data).toEqual(pendingCounts)
      expect(result.current.detail.data).toEqual(pending)
    })

    await act(async () => {
      await expect(result.current.run('approve', pending.id)).resolves.toEqual({
        reason: 'The booking was already approved.',
      })
    })

    await waitFor(() => {
      expect(result.current.list.data?.items).toEqual([])
      expect(result.current.counts.data).toEqual(updatedCounts)
      expect(result.current.detail.data).toMatchObject({
        status: 'CONFIRMED',
        paymentStatus: 'HELD',
      })
    })

    const approval = fetchMock.mock.calls.filter(([url]) => url === `${detailPath}/approval`)
    expect(approval).toHaveLength(1)
    expect(approval[0][1]).toMatchObject({ method: 'POST', body: undefined })
    expect(
      fetchMock.mock.calls.filter(([url]) => url === '/api/bookings/counts?branchId=osaka'),
    ).toHaveLength(2)
  })

  it('retries the Booking request using the new access token from the Account cookie refresh', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ detail: 'Expired' }, 401))
      .mockResolvedValueOnce(json({ accessToken: 'new-booking-token', tokenType: 'Bearer' }))
      .mockResolvedValueOnce(json(pending))

    await expect(bookingService.get(pending.id)).resolves.toEqual(pending)
    const [original, refresh, retry] = fetchMock.mock.calls
    expect(original[0]).toBe(detailPath)
    expect(new Headers(original[1]?.headers).get('Authorization')).toBe(
      'Bearer booking-fixture-token',
    )
    expect(refresh[0]).toBe('/api/auth/refresh')
    expect(refresh[1]).toMatchObject({ method: 'POST', credentials: 'include' })
    expect(refresh[1]?.body).toBeUndefined()
    expect(retry[0]).toBe(detailPath)
    expect(new Headers(retry[1]?.headers).get('Authorization')).toBe('Bearer new-booking-token')
    expect(useSessionStore.getState().accessToken).toBe('new-booking-token')
  })

  it('shares a cookie refresh when booking detail and counts expire together', async () => {
    const countsPath = '/api/bookings/counts'
    let releaseRefresh = () => {}
    const refreshReady = new Promise<void>((resolve) => {
      releaseRefresh = resolve
    })
    const expiredPaths: string[] = []
    const retriedPaths: string[] = []
    fetchMock.mockImplementation(async (input, init) => {
      const path = String(input)
      if (path === '/api/auth/refresh') {
        await refreshReady
        return json({ accessToken: 'new-booking-token', tokenType: 'Bearer' })
      }
      const token = new Headers(init?.headers).get('Authorization')
      if (token === 'Bearer booking-fixture-token') {
        expiredPaths.push(path)
        return json({ detail: 'Expired' }, 401)
      }
      expect(token).toBe('Bearer new-booking-token')
      retriedPaths.push(path)
      if (path === detailPath) return json(pending)
      if (path === countsPath) return json(pendingCounts)
      throw new Error(`Unexpected Booking request: ${path}`)
    })

    const results = Promise.all([bookingService.get(pending.id), bookingService.counts(null)])
    try {
      await waitFor(() => {
        expect(expiredPaths).toEqual([detailPath, countsPath])
        expect(fetchMock.mock.calls.some(([url]) => url === '/api/auth/refresh')).toBe(true)
      })
    } finally {
      releaseRefresh()
    }

    await expect(results).resolves.toEqual([pending, pendingCounts])
    expect(retriedPaths.sort()).toEqual([detailPath, countsPath].sort())
    const refreshes = fetchMock.mock.calls.filter(([url]) => url === '/api/auth/refresh')
    expect(refreshes).toHaveLength(1)
    expect(refreshes[0][1]).toMatchObject({ method: 'POST', credentials: 'include' })
    expect(refreshes[0][1]?.body).toBeUndefined()
  })

  it('clears the browser session when Account refuses the refresh', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ detail: 'Expired' }, 401))
      .mockResolvedValueOnce(json({ detail: 'Invalid credentials' }, 401))

    await expect(bookingService.get(pending.id)).rejects.toMatchObject({ status: 401 })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(useSessionStore.getState()).toMatchObject({
      accessToken: null,
      provider: null,
      expired: true,
    })
  })

  it.each([
    {
      action: 'approve',
      route: 'approval',
      body: undefined,
      booking: { ...pending, status: 'CONFIRMED', decidedAt: approvalTime },
    },
    {
      action: 'cancel',
      route: 'cancellation',
      body: '{}',
      booking: {
        ...pending,
        status: 'CANCELLED',
        cancelledBy: 'PROVIDER',
        paymentStatus: 'REFUND_PENDING',
        decidedAt: approvalTime,
      },
    },
    {
      action: 'archive',
      route: 'archive',
      body: undefined,
      booking: { ...pending, status: 'CONFIRMED', decidedAt: approvalTime, archived: true },
    },
  ] as const)(
    'sends the $action action from the Booking panel',
    async ({ action, route, body, booking }) => {
      fetchMock.mockResolvedValueOnce(json(booking))
      const { result } = renderHook(() => useBookingActions(), { wrapper: Providers })

      await act(async () => {
        await expect(result.current(action, pending.id)).resolves.toEqual({ booking })
      })

      expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
        `${detailPath}/${route}`,
        expect.objectContaining({ method: 'POST', body }),
      )
      expect(client.getQueryData(bookingKeys.one(pending.id))).toEqual(booking)
    },
  )

  it('sends a JSON cancellation reason and keeps the returned refund status separate', async () => {
    const cancelled = {
      ...pending,
      status: 'CANCELLED',
      cancelledBy: 'PROVIDER',
      decidedAt: '2026-12-15T02:00:00Z',
      paymentStatus: 'REFUND_PENDING',
    } satisfies Booking
    fetchMock.mockResolvedValueOnce(json(cancelled))

    await expect(bookingService.cancel(pending.id, 'Room unavailable')).resolves.toEqual(cancelled)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe(`${detailPath}/cancellation`)
    expect(init?.method).toBe('POST')
    expect(new Headers(init?.headers).get('Content-Type')).toBe('application/json')
    expect(JSON.parse(String(init?.body))).toEqual({ reason: 'Room unavailable' })
  })
})

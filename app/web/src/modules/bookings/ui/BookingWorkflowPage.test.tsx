import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { installMockApi } from '@/dev/mockApi'
import { HttpError } from '@/shared/http/httpClient'
import { bookingService, type Booking } from '../services/bookingService'
import { BookingWorkflowPage } from './BookingWorkflowPage'
import { statusSummary } from './status'

const booking: Booking = {
  id: 'bk-new',
  guestName: 'Aiko Tanaka',
  guestEmail: 'aiko@example.test',
  premiumMember: false,
  branchId: 'osaka',
  branchName: 'Osaka',
  roomName: 'Single',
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
  nightlyPrice: 100,
  discount: null,
  totalPrice: 100,
  currency: 'USD',
  createdAt: '2026-12-15T01:00:00Z',
  history: [],
}

class ManualPaging {
  observe() {}
  disconnect() {}
}

function renderBookings(initialEntries = ['/bookings']) {
  vi.stubGlobal('IntersectionObserver', ManualPaging)
  vi.spyOn(bookingService, 'branches').mockResolvedValue([{ id: 'osaka', name: 'Osaka' }])
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(
    [
      { path: '/bookings', element: <BookingWorkflowPage /> },
      { path: '/bookings/:bookingId', element: <BookingWorkflowPage /> },
    ],
    { initialEntries },
  )
  const { container } = render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  const dialog = container.querySelector('dialog')!
  // jsdom reflects `open` but does not implement the native dialog methods.
  dialog.showModal ??= () => {
    dialog.open = true
  }
  dialog.close ??= () => {
    dialog.open = false
  }
  return router
}

afterEach(() => {
  cleanup()
  sessionStorage.removeItem('mock-api-signed-in')
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('retains the cursor for one filter and restarts pagination when going Back', async () => {
  const older = {
    ...booking,
    id: 'bk-old',
    guestName: 'Aiko Sato',
    createdAt: '2026-12-14T10:00:00Z',
  }
  const other = { ...booking, id: 'bk-min', guestName: 'Min Seo' }
  const list = vi.spyOn(bookingService, 'list').mockImplementation(async (filter, cursor) => {
    if (filter.search === 'Min') return { items: [other], nextCursor: null }
    if (cursor === 'opaque-page-2') return { items: [older], nextCursor: null }
    return { items: [booking], nextCursor: 'opaque-page-2' }
  })
  vi.spyOn(bookingService, 'counts').mockResolvedValue({
    PENDING: 2,
    CONFIRMED: 0,
    CANCELLED: 0,
    ARCHIVED: 0,
  })
  const router = renderBookings(['/bookings?q=Min', '/bookings?q=Aiko&branch=osaka'])

  await screen.findByRole('link', { name: 'Aiko Tanaka' })
  fireEvent.click(screen.getByRole('button', { name: 'Load more' }))
  await screen.findByRole('link', { name: 'Aiko Sato' })
  expect(screen.getAllByRole('link', { name: /^Aiko/ }).map((link) => link.textContent)).toEqual([
    'Aiko Tanaka',
    'Aiko Sato',
  ])
  expect(list).toHaveBeenCalledWith(
    { tab: 'PENDING', search: 'Aiko', branchId: 'osaka' },
    'opaque-page-2',
  )

  await act(() => router.navigate(-1))
  await screen.findByRole('link', { name: 'Min Seo' })
  expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('Min')
  expect(list).toHaveBeenLastCalledWith({ tab: 'PENDING', search: 'Min', branchId: null }, null)
})

it('returns focus to the guest link when the detail panel is closed with Escape', async () => {
  vi.spyOn(bookingService, 'list').mockResolvedValue({ items: [booking], nextCursor: null })
  vi.spyOn(bookingService, 'counts').mockResolvedValue({
    PENDING: 1,
    CONFIRMED: 0,
    CANCELLED: 0,
    ARCHIVED: 0,
  })
  vi.spyOn(bookingService, 'get').mockResolvedValue(booking)
  renderBookings()

  const link = await screen.findByRole('link', { name: 'Aiko Tanaka' })
  link.focus()
  fireEvent.click(link)
  const heading = await screen.findByRole('heading', { name: 'Aiko Tanaka' })
  expect(document.activeElement).toBe(heading)
  fireEvent.keyDown(heading, { key: 'Escape' })
  await waitFor(() => {
    expect(screen.queryByRole('heading', { name: 'Aiko Tanaka' })).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Aiko Tanaka' }))
  })
})

it('closes a conflicted confirmation and refreshes both the Pending count and detail', async () => {
  let pending = true
  const confirmed = { ...booking, status: 'CONFIRMED' as const, paymentStatus: 'RELEASED' as const }
  vi.spyOn(bookingService, 'list').mockImplementation(async () => ({
    items: pending ? [booking] : [],
    nextCursor: null,
  }))
  const counts = vi.spyOn(bookingService, 'counts').mockImplementation(async () => ({
    PENDING: pending ? 1 : 0,
    CONFIRMED: pending ? 0 : 1,
    CANCELLED: 0,
    ARCHIVED: 0,
  }))
  vi.spyOn(bookingService, 'get').mockImplementation(async () => (pending ? booking : confirmed))
  const approve = vi.spyOn(bookingService, 'approve').mockImplementation(async () => {
    pending = false
    throw new HttpError(409, { message: 'The booking was already approved.' })
  })
  renderBookings()

  fireEvent.click(await screen.findByRole('link', { name: 'Aiko Tanaka' }))
  await waitFor(() => {
    const tab = screen.getByRole('tab', { name: /^Pending/ })
    expect(tab.textContent?.replace(/\s/g, '')).toBe('Pending1waiting')
  })
  fireEvent.click(await screen.findByRole('button', { name: 'Approve booking' }))
  const dialog = await screen.findByRole('dialog')
  fireEvent.click(within(dialog).getByRole('button', { name: 'Approve booking' }))

  await screen.findByText('The booking was already approved.')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Approve booking' })).toBeNull()
  expect(within(screen.getByRole('complementary')).getByText('Confirmed')).toBeTruthy()
  expect(screen.getByRole('tab', { name: 'Pending' })).toBeTruthy()
  expect(counts).toHaveBeenCalledTimes(2)
  expect(approve).toHaveBeenCalledTimes(1)
})

it('reports held money as unsettled after either booking decision', () => {
  expect(statusSummary({ ...booking, status: 'CONFIRMED' }).detail).toContain(
    'Payment release is pending.',
  )
  expect(
    statusSummary({ ...booking, status: 'CANCELLED', cancelledBy: 'PROVIDER' }).detail,
  ).toContain('Refund confirmation is pending.')
})

it('keeps the demo pending rows newest first and preserves the record through archiving', async () => {
  vi.stubGlobal('fetch', vi.fn())
  installMockApi()
  sessionStorage.setItem('mock-api-signed-in', '1')

  const pendingFilter = { tab: 'PENDING', search: '', branchId: null } as const
  const { items: rows } = await bookingService.list(pendingFilter, null)
  expect(rows.length).toBeGreaterThan(1)
  expect(rows.map((row) => row.createdAt)).toEqual(
    rows.map((row) => row.createdAt).sort((a, b) => b.localeCompare(a)),
  )

  const confirmed = await bookingService.list({ ...pendingFilter, tab: 'CONFIRMED' }, null)
  const record = confirmed.items[0]
  await bookingService.archive(record.id)
  const archived = await bookingService.get(record.id)
  expect(archived).toMatchObject({
    id: record.id,
    status: record.status,
    paymentStatus: record.paymentStatus,
    archived: true,
  })
})

it.each([
  ['an empty email', { guestEmail: '' }],
  ['no email', {}],
])('shows a booking with %s and the empty fields left out', async (_name, email) => {
  const {
    guestEmail: _,
    roomPhotoUrl: __,
    cancelledBy: ___,
    refundFailureReason: ____,
    discount: _____,
    decidedAt: ______,
    ...rest
  } = booking
  const sent: Booking = { ...rest, ...email }
  vi.spyOn(bookingService, 'list').mockResolvedValue({ items: [sent], nextCursor: null })
  vi.spyOn(bookingService, 'counts').mockResolvedValue({
    PENDING: 1,
    CONFIRMED: 0,
    CANCELLED: 0,
    ARCHIVED: 0,
  })
  vi.spyOn(bookingService, 'get').mockResolvedValue(sent)
  renderBookings(['/bookings/bk-new'])
  expect(await screen.findByText('Waiting for your approval')).toBeTruthy()
  expect(screen.getByText('Membership')).toBeTruthy()
  expect(screen.getByText('No photo yet')).toBeTruthy()
  expect(screen.queryByText('Email')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Copy email' })).toBeNull()
  expect(screen.queryByText(/Premium discount/)).toBeNull()
})

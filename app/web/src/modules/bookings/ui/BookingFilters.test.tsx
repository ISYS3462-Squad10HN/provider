import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { dialog, Failure, press, renderScreen, signIn, stubServer, type } from '@/test/screen'
import type { Booking } from '../services/bookingService'
import { BookingWorkflowPage } from './BookingWorkflowPage'
import { allowedActions, statusSummary } from './status'

const booking: Booking = {
  id: 'bk-0001-aiko',
  guestName: 'Aiko Tanaka',
  guestEmail: 'aiko@example.jp',
  premiumMember: true,
  branchId: 'br-1',
  branchName: 'Kyoto Gion',
  roomName: 'Garden double',
  roomPhotoUrl: null,
  roomCount: 2,
  checkIn: '2027-01-12',
  checkOut: '2027-01-15',
  adults: 2,
  children: 1,
  status: 'PENDING',
  cancelledBy: null,
  decidedAt: null,
  archived: false,
  paymentStatus: 'HELD',
  refundFailureReason: null,
  nightlyPrice: 12000,
  discount: { name: 'Winter 10%', amount: 7200 },
  totalPrice: 64800,
  currency: 'JPY',
  createdAt: '2026-12-20T03:00:00Z',
  history: [],
}
const LIST = 'GET /bookings'

function open(path: string, items: Booking[] = [booking]) {
  const server = stubServer({
    [LIST]: { items, nextCursor: null },
    'GET /bookings/counts': { PENDING: 1, CONFIRMED: 4, CANCELLED: 0, ARCHIVED: 0 },
    'GET /catalogue/JP/branches': [{ branchId: 'br-1', name: 'Kyoto Gion' }],
    'GET /catalogue/KR/branches': [{ branchId: 'br-2', name: 'Osaka Namba' }],
    'GET /bookings/bk-0001-aiko': booking,
  })
  const { router } = renderScreen(
    [
      { path: '/bookings', element: <BookingWorkflowPage /> },
      { path: '/bookings/:bookingId', element: <BookingWorkflowPage /> },
    ],
    path,
  )
  const lastList = () => server.calls(LIST).at(-1)!.query
  return { server, router, lastList }
}

beforeEach(() => signIn())
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  useSessionStore.getState().signOut()
})

describe('W-01 filters', () => {
  it('asks for exactly what the address says, so a shared link shows the same list', async () => {
    const { lastList } = open('/bookings?tab=CONFIRMED&q=aiko&branch=br-2')
    await screen.findByRole('link', { name: 'Aiko Tanaka' })
    expect(lastList()).toEqual({
      tab: 'CONFIRMED',
      q: 'aiko',
      branchId: 'br-2',
    })
    expect((screen.getByLabelText('Search bookings') as HTMLInputElement).value).toBe('aiko')
  })

  it('ignores an impossible shared-link date and replaces the URL only for a complete date', async () => {
    const { router, server, lastList } = open('/bookings?tab=CONFIRMED&from=2027-02-31')
    await screen.findByRole('link', { name: 'Aiko Tanaka' })
    expect(lastList()).toEqual({ tab: 'CONFIRMED' })
    expect(screen.getByLabelText('Sort bookings')).toHaveProperty('value', 'requested-desc')
    const input = screen.getByLabelText('Check-in from')
    const requests = server.calls(LIST).length
    fireEvent.change(input, { target: { value: '0002-01-10' } })
    fireEvent.change(input, { target: { value: '0020-01-10' } })
    expect(server.calls(LIST)).toHaveLength(requests)
    expect(router.state.location.search).toContain('2027-02-31')
    fireEvent.change(input, { target: { value: '2027-01-10' } })
    await waitFor(() => expect(lastList()).toEqual({ tab: 'CONFIRMED', from: '2027-01-10' }))
    expect(router.state.historyAction).toBe('REPLACE')
    expect(input).toHaveProperty('value', '2027-01-10')
  })

  it('offers to clear location and date filters when they hide bookings', async () => {
    const { server, router } = open('/bookings?tab=CONFIRMED&country=JP&from=2027-01-15', [])
    expect(await screen.findByText('No bookings match these filters.')).toBeTruthy()
    server.answer(LIST, { items: [booking], nextCursor: null })
    press('Clear filters')
    expect(await screen.findByRole('link', { name: 'Aiko Tanaka' })).toBeTruthy()
    expect(router.state.location.search).toBe('?tab=CONFIRMED')
  })

  it('opens Pending for an unknown tab in the address', async () => {
    const { lastList } = open('/bookings?tab=nonsense')
    await screen.findByRole('link', { name: 'Aiko Tanaka' })
    expect(lastList()).toEqual({ tab: 'PENDING' })
  })

  it('searches from 2 characters, once typing stops', async () => {
    const { server, router, lastList } = open('/bookings')
    await screen.findByRole('link', { name: 'Aiko Tanaka' })
    const before = server.calls(LIST).length
    type('Search bookings', 'a')
    await new Promise((done) => setTimeout(done, 350))
    expect(server.calls(LIST)).toHaveLength(before)

    type('Search bookings', 'ai')
    type('Search bookings', ' aiko ')
    await waitFor(() => expect(lastList()).toEqual({ tab: 'PENDING', q: 'aiko' }))
    expect(server.calls(LIST)).toHaveLength(before + 1)
    expect(router.state.location.search).toBe('?q=aiko')
  })

  it('keeps the search when the tab or branch changes, and the filters when a booking opens', async () => {
    const { router, lastList } = open('/bookings?q=aiko')
    await screen.findByRole('option', { name: 'Osaka Namba' })
    fireEvent.click(screen.getByRole('tab', { name: /Cancelled/ }))
    type('Branch', 'br-1')
    await waitFor(() =>
      expect(lastList()).toEqual({ tab: 'CANCELLED', q: 'aiko', branchId: 'br-1' }),
    )
    fireEvent.click(await screen.findByRole('link', { name: 'Aiko Tanaka' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/bookings/bk-0001-aiko'))
    expect(router.state.location.search).toBe('?q=aiko&tab=CANCELLED&branch=br-1')
  })

  it('says nothing matches the search, not that there are no bookings, and clears it', async () => {
    const { server, router } = open('/bookings?q=zz', [])
    expect(await screen.findByText('No bookings match ‘zz’.')).toBeTruthy()
    server.answer(LIST, { items: [booking], nextCursor: null })
    press('Clear search', screen.getByRole('tabpanel'))
    expect(await screen.findByRole('link', { name: 'Aiko Tanaka' })).toBeTruthy()
    expect(router.state.location.search).toBe('')
  })
})

describe('W-02 one booking', () => {
  it('adds up: nights × price × rooms, minus the discount, is the total', async () => {
    open('/bookings/bk-0001-aiko')
    const price = (await screen.findByRole('heading', { name: 'Price' })).closest('section')!
    expect(price.textContent).toContain('¥12,000 × 3 nights × 2 rooms')
    expect(price.textContent).toContain('¥72,000')
    expect(price.textContent).toContain('−¥7,200')
    expect(price.textContent).toContain('Total¥64,800')
  })

  it('approves only after the question, and once', async () => {
    const { server } = open('/bookings/bk-0001-aiko')
    const APPROVE = 'POST /bookings/bk-0001-aiko/approval'
    const approved = { ...booking, status: 'CONFIRMED', paymentStatus: 'RELEASED' }
    server.answer(APPROVE, () => {
      server.answer('GET /bookings/bk-0001-aiko', approved)
      return approved
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Approve booking' }))
    expect(server.calls(APPROVE)).toHaveLength(0)
    press('Approve booking', await dialog('Approve booking?'))

    expect(await screen.findByText('Confirmed')).toBeTruthy()
    expect(server.calls(APPROVE)).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Approve booking' })).toBeNull()
  })

  it('keeps the question open when the service is down, so nobody thinks it was cancelled', async () => {
    const { server } = open('/bookings/bk-0001-aiko')
    server.answer('POST /bookings/bk-0001-aiko/cancellation', new Failure(503))
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel booking' }))
    const question = await dialog('Cancel booking?')
    press('Cancel booking', question)
    expect(await screen.findByText(/booking service is not responding/)).toBeTruthy()
    expect(question.hasAttribute('open')).toBe(true)
    expect(screen.getByText('Waiting for your approval')).toBeTruthy()
  })
})

describe('booking rules', () => {
  const at = (over: Partial<Booking>) => ({ ...booking, ...over })

  it.each([
    ['pending', at({}), { approve: true, cancel: true, archive: false }],
    ['confirmed', at({ status: 'CONFIRMED' }), { approve: false, cancel: true, archive: true }],
    ['cancelled', at({ status: 'CANCELLED' }), { approve: false, cancel: false, archive: true }],
    [
      'archived',
      at({ status: 'CONFIRMED', archived: true }),
      { approve: false, cancel: false, archive: false },
    ],
  ])('%s: only the actions that make sense', (_, given, expected) => {
    expect(allowedActions(given)).toEqual(expected)
  })

  it('says who cancelled and why a refund failed', () => {
    const summary = statusSummary(
      at({
        status: 'CANCELLED',
        cancelledBy: 'CUSTOMER',
        decidedAt: '2026-12-21T03:00:00Z',
        paymentStatus: 'FAILED',
        refundFailureReason: 'EXPIRED_CARD',
        refundAmount: 5000,
      }),
    )
    expect(summary).toEqual({
      tone: 'problem',
      title: 'Cancelled by the guest 21 Dec 2026',
      detail: 'Refund of ¥5,000 failed: expired card.',
    })
  })

  it.each([
    ['lost_or_stolen_card', 'Refund of ¥64,800 failed: lost or stolen card.'],
    ['The bank refused it.', 'Refund of ¥64,800 failed: The bank refused it.'],
    ['UNKNOWN', 'Refund of ¥64,800 failed.'],
    ['', 'Refund of ¥64,800 failed.'],
    [null, 'Refund of ¥64,800 failed.'],
  ])('explains a failed refund in words when the reason is %j', (refundFailureReason, detail) => {
    const failed = {
      status: 'CANCELLED',
      paymentStatus: 'FAILED',
      refundAmount: 64_800,
      refundFailureReason,
    } as const
    expect(statusSummary(at(failed)).detail).toBe(detail)
  })

  it('says when paying the provider failed, not that it is still pending', () => {
    const confirmed = { status: 'CONFIRMED', decidedAt: '2026-12-21T03:00:00Z' } as const
    expect(statusSummary(at({ ...confirmed, paymentStatus: 'FAILED' }))).toEqual({
      tone: 'problem',
      title: 'Confirmed 21 Dec 2026',
      detail: 'Paying you ¥64,800 failed. The booking still stands.',
    })
    expect(statusSummary(at({ ...confirmed, paymentStatus: 'HELD' }))).toMatchObject({
      tone: 'done',
      detail: 'Payment release is pending.',
    })
  })

  it('doesn’t call a refund done while it is on its way', () => {
    const { tone, detail } = statusSummary(
      at({ status: 'CANCELLED', cancelledBy: 'PROVIDER', paymentStatus: 'REFUND_PENDING' }),
    )
    expect([tone, detail]).toEqual(['ended', 'Refund to the guest is on its way.'])
  })
})

import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { dialog, Failure, OFFLINE, press, renderScreen, signIn, stubServer } from '@/test/screen'
import type { Booking } from '../services/bookingService'
import { BookingWorkflowPage } from './BookingWorkflowPage'

const booking: Booking = {
  id: 'bk-1',
  guestName: 'Aiko Tanaka',
  guestEmail: '',
  premiumMember: false,
  branchId: 'br-1',
  branchName: 'Kyoto Gion',
  roomName: 'Garden double',
  roomPhotoUrl: null,
  roomCount: 1,
  checkIn: '2027-01-12',
  checkOut: '2027-01-15',
  adults: 2,
  children: 0,
  status: 'PENDING',
  cancelledBy: null,
  decidedAt: null,
  archived: false,
  paymentStatus: 'HELD',
  refundFailureReason: null,
  nightlyPrice: 100,
  discount: null,
  totalPrice: 300,
  currency: 'USD',
  createdAt: '2026-12-20T03:00:00Z',
  history: [],
}
const ONE = 'GET /bookings/bk-1'
const APPROVE = 'POST /bookings/bk-1/approval'
const CANCEL = 'POST /bookings/bk-1/cancellation'
const ARCHIVE = 'POST /bookings/bk-1/archive'
const cancelled: Booking = {
  ...booking,
  status: 'CANCELLED',
  cancelledBy: 'PROVIDER',
  paymentStatus: 'REFUND_PENDING',
}

function open(shown: Booking = booking) {
  const server = stubServer({
    'GET /bookings': { items: [shown], nextCursor: null },
    'GET /bookings/counts': { PENDING: 1, CONFIRMED: 0, CANCELLED: 0, ARCHIVED: 0 },
    'GET /catalogue/JP/branches': [
      { branchId: 'br-1', name: 'Kyoto Gion' },
      { branchId: 'br-2', name: 'Osaka Namba' },
    ],
    'GET /catalogue/KR/branches': [],
    [ONE]: shown,
  })
  const { router } = renderScreen(
    [
      { path: '/bookings', element: <BookingWorkflowPage /> },
      { path: '/bookings/:bookingId', element: <BookingWorkflowPage /> },
    ],
    '/bookings/bk-1',
  )
  return { server, router }
}

/** Presses the button, then answers its question with the same word. */
async function decide(action: string, question: string | RegExp) {
  fireEvent.click(await screen.findByRole('button', { name: action }))
  const asked = await dialog(question)
  press(action, asked)
  return asked
}

beforeEach(() => signIn())
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  useSessionStore.getState().signOut()
})

describe('W-02 decisions', () => {
  it('cancels once, then shows the refund as on its way and offers no second decision', async () => {
    const { server } = open()
    server.answer(CANCEL, () => {
      server.answer(ONE, cancelled)
      return cancelled
    })
    await decide('Cancel booking', 'Cancel booking?')
    expect(await screen.findByText(/^Cancelled by you/)).toBeTruthy()
    expect(screen.getByText(/to the guest is on its way/)).toBeTruthy()
    expect(server.calls(CANCEL)).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Approve booking' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Cancel booking' })).toBeNull()
  })

  it('keeps the booking when the question is answered with Keep booking', async () => {
    const { server } = open()
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel booking' }))
    press('Keep booking', await dialog('Cancel booking?'))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(server.calls(CANCEL)).toHaveLength(0)
  })

  it('archives a decided booking, which then has no buttons left', async () => {
    const { server } = open(cancelled)
    server.answer(ARCHIVE, () => {
      const archived = { ...cancelled, archived: true }
      server.answer(ONE, archived)
      return archived
    })
    await decide('Archive booking', /^Archive Aiko Tanaka/)
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Archive booking' })).toBeNull(),
    )
    expect(server.calls(ARCHIVE)).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Cancel booking' })).toBeNull()
  })

  it('says there is no connection, keeps the question, and can be pressed again', async () => {
    const { server } = open()
    server.answer(APPROVE, OFFLINE)
    const question = await decide('Approve booking', 'Approve booking?')
    expect(await screen.findByText(/Could not reach the server/)).toBeTruthy()
    const approved = { ...booking, status: 'CONFIRMED' as const }
    server.answer(APPROVE, () => {
      server.answer(ONE, approved)
      return approved
    })
    press('Approve booking', question)
    expect(await screen.findByText(/^Confirmed/)).toBeTruthy()
    expect(screen.getByText('Payment release is pending.')).toBeTruthy()
    expect(server.calls(APPROVE)).toHaveLength(2)
  })

  it.each([
    [409, 'This booking has changed. Review the latest details before taking action.'],
    [404, 'This booking is no longer available.'],
  ])('explains a %i that comes without a reason', async (status, message) => {
    const { server } = open()
    server.answer(APPROVE, new Failure(status))
    await decide('Approve booking', 'Approve booking?')
    expect(await screen.findByText(message)).toBeTruthy()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
})

it('W-01: filters by branch, and shows all branches again', async () => {
  const { server, router } = open()
  await screen.findByRole('option', { name: 'Osaka Namba' })
  const branch = screen.getByLabelText('Branch')
  fireEvent.change(branch, { target: { value: 'br-2' } })
  await waitFor(() =>
    expect(server.calls('GET /bookings').at(-1)!.query).toMatchObject({ branchId: 'br-2' }),
  )
  expect(router.state.location.search).toBe('?branch=br-2')
  fireEvent.change(screen.getByLabelText('Branch'), { target: { value: '' } })
  await waitFor(() => expect(router.state.location.search).toBe(''))
})

import { cleanup, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { renderScreen, signIn, stubServer } from '@/test/screen'
import { CheckoutReturnScreen } from './CheckoutReturnScreen'
import { SubscriptionScreen } from './SubscriptionScreen'

const RESULT = 'GET /subscriptions/checkouts/cs_1'

function comeBack(query: string, result?: unknown) {
  const server = stubServer({ [RESULT]: result })
  renderScreen(
    [{ path: '/subscription/return', element: <CheckoutReturnScreen /> }],
    '/subscription/return' + query,
  )
  return server
}

beforeEach(() => signIn())
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  useSessionStore.getState().signOut()
})

describe('W-11 a payment that didn’t happen', () => {
  it.each([
    ['FAILED', 'Payment didn’t go through', /use another card/],
    ['CANCELLED', 'Payment cancelled', /You can subscribe any time/],
  ])('%s: nothing was charged, with a way back', async (status, title, advice) => {
    comeBack('?session_id=cs_1', { status })
    expect(await screen.findByRole('heading', { name: title })).toBeTruthy()
    expect(screen.getByText(/Nothing was charged/).textContent).toMatch(advice)
    expect(screen.getByRole('link', { name: 'Back to Partner network' }).getAttribute('href')).toBe(
      '/subscription',
    )
  })

  it('believes the payment provider’s Cancel button without asking', async () => {
    const server = comeBack('?session_id=cs_1&result=cancelled')
    expect(await screen.findByRole('heading', { name: 'Payment cancelled' })).toBeTruthy()
    expect(server.sent).toHaveLength(0)
  })

  it('doesn’t say "paid" or "cancelled" for an address without a payment', async () => {
    const server = comeBack('')
    expect(
      await screen.findByRole('heading', { name: 'We couldn’t find this payment' }),
    ).toBeTruthy()
    expect(server.sent).toHaveLength(0)
  })
})

it('W-10 lists each payment with what it covers, and links a receipt only where there is one', async () => {
  const payment = {
    paidAt: '2026-06-01T03:00:00Z',
    periodStart: '2026-06-01',
    periodEnd: '2027-05-31',
    status: 'PAID',
    amount: 200,
    currency: 'USD',
  }
  stubServer({
    'GET /subscriptions/partner-network': {
      active: true,
      status: 'ACTIVE',
      startedAt: '2026-06-01T00:00:00Z',
      endsAt: '2027-05-31T00:00:00Z',
      renewFrom: '2027-05-01T00:00:00Z',
      annualFee: 200,
      currency: 'USD',
    },
    'GET /subscriptions/partner-network/payments': [
      { ...payment, id: 'pay-1', receiptUrl: 'https://pay.example/receipt' },
      { ...payment, id: 'pay-2', paidAt: '2025-06-01T03:00:00Z', receiptUrl: null },
    ],
  })
  renderScreen([{ path: '/', element: <SubscriptionScreen /> }], '/')
  const link = await screen.findByRole('link', { name: /^Receipt/ })
  const [, first, second] = within(link.closest('table')!).getAllByRole('row')
  expect(within(first).getByText('1 Jun 2026')).toBeTruthy()
  expect(within(second).getByText('1 Jun 2025')).toBeTruthy()
  expect(within(first).getByText(/200/)).toBeTruthy()
  expect(link.getAttribute('href')).toBe('https://pay.example/receipt')
  expect(within(second).queryByText(/Receipt/)).toBeNull()
})

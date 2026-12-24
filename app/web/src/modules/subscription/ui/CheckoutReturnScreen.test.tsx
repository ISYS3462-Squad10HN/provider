import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HttpError } from '@/shared/http/httpClient'
import { CHECK_FOR } from '../hooks/usePartnerNetwork'
import { subscriptionService, type CheckoutResult } from '../services/subscriptionService'
import { CheckoutReturnScreen } from './CheckoutReturnScreen'

const pending = { status: 'PENDING' } as CheckoutResult
const paid = {
  status: 'PAID',
  amount: 120000,
  currency: 'JPY',
  validUntil: '2027-12-19',
} as CheckoutResult

function renderReturn() {
  // No query retries here: each check is one call, so the counts below are exact.
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/subscription/return?session_id=cs_1']}>
        <CheckoutReturnScreen />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))

beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }))
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('W-11 payment result', () => {
  it('keeps confirming through a failed check, then shows the paid result', async () => {
    vi.spyOn(subscriptionService, 'checkoutResult')
      .mockResolvedValueOnce(pending)
      .mockRejectedValueOnce(new HttpError(503, null))
      .mockResolvedValueOnce(paid)
    renderReturn()

    expect(await screen.findByText('Confirming your payment')).toBeTruthy()
    await wait(2_100)
    expect(screen.getByText('Confirming your payment')).toBeTruthy()
    expect(screen.queryByText('We couldn’t find this payment')).toBeNull()
    await wait(2_100)
    expect(await screen.findByText('Partner network is on')).toBeTruthy()
  })

  it('keeps confirming while the gateway is rate-limiting (429) or times out (408), then shows the paid result', async () => {
    const check = vi
      .spyOn(subscriptionService, 'checkoutResult')
      .mockResolvedValueOnce(pending)
      .mockRejectedValueOnce(new HttpError(429, null))
      .mockRejectedValueOnce(new HttpError(408, null))
      .mockResolvedValueOnce(paid)
    renderReturn()

    expect(await screen.findByText('Confirming your payment')).toBeTruthy()
    await wait(2_100)
    await wait(2_100)
    expect(check).toHaveBeenCalledTimes(3)
    expect(screen.getByText('Confirming your payment')).toBeTruthy()
    expect(screen.queryByText('We couldn’t find this payment')).toBeNull()
    await wait(2_100)
    expect(await screen.findByText('Partner network is on')).toBeTruthy()
  })

  it('says it can’t find the payment only when the service says it doesn’t know it', async () => {
    const check = vi
      .spyOn(subscriptionService, 'checkoutResult')
      .mockRejectedValue(new HttpError(404, null))
    renderReturn()

    expect(await screen.findByText('We couldn’t find this payment')).toBeTruthy()
    await wait(10_000)
    expect(check).toHaveBeenCalledTimes(1)
  })

  it('stops asking after 2 minutes, and asks again only when told to', async () => {
    const check = vi.spyOn(subscriptionService, 'checkoutResult').mockResolvedValue(pending)
    renderReturn()

    expect(await screen.findByText('Confirming your payment')).toBeTruthy()
    await wait(CHECK_FOR + 100)
    expect(screen.getByText('This is taking longer than usual')).toBeTruthy()
    const asked = check.mock.calls.length
    await wait(20_000)
    expect(check).toHaveBeenCalledTimes(asked)

    check.mockResolvedValue(paid)
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }))
    expect(await screen.findByText('Partner network is on')).toBeTruthy()
  })
})

import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { Failure, press, renderScreen, signIn, stubServer } from '@/test/screen'
import { useRenewalDaysLeft } from '../hooks/usePartnerNetwork'
import type { PartnerNetwork } from '../services/subscriptionService'
import { PartnerNetworkSummary } from './PartnerNetworkSummary'
import { SubscriptionScreen } from './SubscriptionScreen'

const none: PartnerNetwork = {
  active: false,
  status: 'NONE',
  startedAt: null,
  endsAt: null,
  renewFrom: null,
  annualFee: 200,
  currency: 'USD',
}
const active: PartnerNetwork = {
  ...none,
  active: true,
  status: 'ACTIVE',
  startedAt: '2026-06-01',
  endsAt: '2027-05-31',
  renewFrom: '2027-05-01',
}
const STATUS = 'GET /subscriptions/partner-network'
const PAYMENTS = 'GET /subscriptions/partner-network/payments'
const CHECKOUT = 'POST /subscriptions/partner-network/checkout'

const assign = vi.fn()

function open(data: PartnerNetwork | Failure, element = <SubscriptionScreen />) {
  const server = stubServer({ [STATUS]: data, [PAYMENTS]: [] })
  renderScreen([{ path: '/', element }], '/')
  return server
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T03:00:00Z') })
  vi.stubGlobal('location', { assign, href: 'http://x/' })
  assign.mockClear()
  signIn()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  useSessionStore.getState().signOut()
})

describe('W-10 the one action that fits the status', () => {
  it('never subscribed: Subscribe, with the price and no empty payments list', async () => {
    const server = open(none)
    expect(await screen.findByRole('button', { name: 'Subscribe for a year' })).toBeTruthy()
    expect(screen.getByText(/200/).textContent).toMatch(/200/)
    expect(screen.queryByRole('heading', { name: 'Payments' })).toBeNull()
    expect(server.calls(PAYMENTS)).toHaveLength(0)
  })

  it('active, long before the end: no way to pay twice, only when renewing opens', async () => {
    open(active)
    expect(await screen.findByText('You can renew from 1 May 2027.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Renew|Subscribe/ })).toBeNull()
  })

  it('within 30 days of the end: Renew, for the year after this one', async () => {
    open({ ...active, endsAt: '2027-01-10' })
    expect(await screen.findByText('Active, ends in 18 days')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Renew for a year' })).toBeTruthy()
    expect(screen.getByText(/Next year:/).textContent).toMatch(/11 Jan 2027.*10 Jan 2028/)
  })

  // Japan and Korea are 9 hours ahead: counting in UTC changed the number at 09:00 there instead of midnight.
  it.each([
    ['just after midnight', '2026-12-31T15:30:00Z'],
    ['just before 09:00', '2026-12-31T23:59:00Z'],
    ['just after 09:00', '2027-01-01T00:01:00Z'],
    ['in the last minute', '2027-01-01T14:59:00Z'],
  ])('counts the days in local time: 1 January, %s', async (_, now) => {
    vi.setSystemTime(new Date(now))
    open({ ...active, startedAt: '2026-01-11', endsAt: '2027-01-10' })
    expect(await screen.findByText('Active, ends in 9 days')).toBeTruthy()
    expect(screen.getByText('356 of 365 days used, 9 days left')).toBeTruthy()
  })

  it('the last paid day counts in full', async () => {
    vi.setSystemTime(new Date('2027-01-10T14:59:00Z'))
    open({ ...active, startedAt: '2026-01-11', endsAt: '2027-01-10' })
    expect(await screen.findByText('Active, ends today')).toBeTruthy()
    expect(screen.getByText('365 of 365 days used, 0 days left')).toBeTruthy()
  })

  it('a first year from 29 February starts on that day', async () => {
    vi.setSystemTime(new Date('2028-02-29T03:00:00Z'))
    open({ ...active, startedAt: '2028-02-29', endsAt: '2029-02-28', renewFrom: '2029-01-29' })
    expect(await screen.findByText('1 of 366 days used, 365 days left')).toBeTruthy()
  })

  it('ended: says when, and offers to subscribe again', async () => {
    open({ ...active, active: false, status: 'EXPIRED', endsAt: '2026-11-30' })
    expect(await screen.findByText('30 Nov 2026')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Subscribe again' })).toBeTruthy()
  })

  it('payment being confirmed: no second payment, only Check again', async () => {
    const server = open({ ...none, status: 'PROCESSING' })
    expect(await screen.findByText('Confirming your payment')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Renew|Subscribe/ })).toBeNull()
    server.answer(STATUS, active)
    press('Check again')
    expect(await screen.findByText('Active')).toBeTruthy()
  })

  it('says it couldn’t load instead of "Not subscribed"', async () => {
    const server = open(new Failure(503))
    const retry = await screen.findByRole('button', { name: 'Try again' })
    expect(screen.queryByText('Not subscribed')).toBeNull()
    server.answer(STATUS, active)
    fireEvent.click(retry)
    expect(await screen.findByText('Active')).toBeTruthy()
  })
})

describe('left open over midnight in Japan and Korea', () => {
  const lastDay = { ...active, startedAt: '2026-01-11', endsAt: '2027-01-10' }
  const ended = { ...lastDay, active: false, status: 'EXPIRED', renewFrom: null }
  // The timer is real and the clock stands still: it goes off after 0.2 s, and the test moves the clock before that.
  const justBefore = (midnight: string) => vi.setSystemTime(Date.parse(midnight) - 200)
  const pass = (midnight: string) => vi.setSystemTime(Date.parse(midnight))
  const INTO_LAST_DAY = '2027-01-09T15:00:00Z'
  const AFTER_LAST_DAY = '2027-01-10T15:00:00Z'

  const Reminder = () => <p>Reminder: {useRenewalDaysLeft() ?? 'none'}</p>
  const everything = (
    <>
      <SubscriptionScreen />
      <PartnerNetworkSummary />
      <Reminder />
    </>
  )

  it('counts the new day everywhere, with one new request', async () => {
    justBefore(INTO_LAST_DAY)
    const server = open(lastDay, everything)
    expect(await screen.findAllByText('Active, ends in 1 day')).toHaveLength(2)
    expect(screen.getByText('364 of 365 days used, 1 day left')).toBeTruthy()
    expect(screen.getByText('Reminder: 1')).toBeTruthy()

    pass(INTO_LAST_DAY)
    expect(await screen.findAllByText('Active, ends today')).toHaveLength(2)
    expect(screen.getByText('365 of 365 days used, 0 days left')).toBeTruthy()
    expect(screen.getByText('Reminder: 0')).toBeTruthy()
    await waitFor(() => expect(server.calls(STATUS)).toHaveLength(2))
    await act(async () => {})
    expect(server.calls(STATUS)).toHaveLength(2)
  })

  it('shows that it ended after the last paid day', async () => {
    justBefore(AFTER_LAST_DAY)
    const server = open(lastDay, everything)
    await screen.findAllByText('Active, ends today')
    server.answer(STATUS, ended)

    pass(AFTER_LAST_DAY)
    expect(await screen.findByRole('button', { name: 'Subscribe again' })).toBeTruthy()
    expect(screen.queryByText(/Active, ends/)).toBeNull()
    expect(screen.getByText('Reminder: none')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'See Partner network' })).toBeTruthy()
    await waitFor(() => expect(server.calls(STATUS)).toHaveLength(2))
  })

  it('shows the new year when it was renewed in another tab', async () => {
    justBefore(AFTER_LAST_DAY)
    const server = open(lastDay)
    await screen.findByText('Active, ends today')
    server.answer(STATUS, { ...lastDay, endsAt: '2028-01-10', renewFrom: '2027-12-11' })

    pass(AFTER_LAST_DAY)
    expect(await screen.findByText('1 of 365 days used, 364 days left')).toBeTruthy()
  })

  it('also says it ended when the service can’t be reached then', async () => {
    justBefore(AFTER_LAST_DAY)
    const server = open(lastDay)
    await screen.findByText('Active, ends today')
    server.answer(STATUS, new Failure(503))

    pass(AFTER_LAST_DAY)
    expect(await screen.findByText(/this may be out of date/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Subscribe again' })).toBeTruthy()
  })

  it('catches up when the computer slept through midnight', async () => {
    vi.setSystemTime(new Date('2027-01-09T03:00:00Z'))
    const server = open(lastDay)
    await screen.findByText('Active, ends in 1 day')
    vi.setSystemTime(new Date('2027-01-10T01:00:00Z'))
    fireEvent(document, new Event('visibilitychange'))
    expect(await screen.findByText('Active, ends today')).toBeTruthy()
    await waitFor(() => expect(server.calls(STATUS)).toHaveLength(2))
  })
})

describe('W-10 paying', () => {
  it('goes to the payment page once, however often the button is pressed', async () => {
    const server = open(none)
    server.answer(CHECKOUT, { checkoutUrl: 'https://checkout.stripe.com/c/1' })
    const button = await screen.findByRole('button', { name: 'Subscribe for a year' })
    fireEvent.click(button)
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://checkout.stripe.com/c/1'))
    // The browser is on its way out: the button stays off.
    expect(button.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(button)
    expect(server.calls(CHECKOUT)).toHaveLength(1)
  })

  it.each([
    [409, { message: 'You can renew from 12 Dec 2027.' }, 'You can renew from 12 Dec 2027.'],
    [409, null, /can’t pay right now/],
    [503, { message: 'Payments aren’t available.' }, /Nothing was charged; try again/],
  ])('stays on the page and says what happened on a %i (%o)', async (status, body, message) => {
    const server = open(none)
    server.answer(CHECKOUT, new Failure(status, body))
    const button = await screen.findByRole('button', { name: 'Subscribe for a year' })
    fireEvent.click(button)
    expect(await screen.findByText(message)).toBeTruthy()
    expect(assign).not.toHaveBeenCalled()
    await act(async () => {})
    expect(button.hasAttribute('aria-disabled')).toBe(false)
  })

  it('shows the subscription as it is now when it was paid in another tab', async () => {
    const server = open(none)
    const button = await screen.findByRole('button', { name: 'Subscribe for a year' })
    server.answer(STATUS, active)
    server.answer(CHECKOUT, new Failure(409, { message: 'Your payment went through.' }))
    button.focus()
    fireEvent.click(button)

    const status = await screen.findByText('Active')
    expect(await screen.findByRole('heading', { name: 'Payments' })).toBeTruthy()
    expect(screen.queryByText('Your payment went through.')).toBeNull()
    // The button is gone: the keyboard focus is on the card, not lost.
    expect(document.activeElement?.contains(status)).toBe(true)
    expect(document.activeElement).not.toBe(document.body)
  })

  it('keeps the reason, the card and the focus when the subscription can’t be loaded again after a refusal', async () => {
    const server = open(none)
    const button = await screen.findByRole('button', { name: 'Subscribe for a year' })
    server.answer(STATUS, new Failure(503))
    server.answer(CHECKOUT, new Failure(409, { message: 'Your payment went through.' }))
    button.focus()
    fireEvent.click(button)

    expect(await screen.findByText('Your payment went through.')).toBeTruthy()
    expect(screen.getByText('Not subscribed')).toBeTruthy()
    expect(document.activeElement).toBe(button)
    expect(screen.getByText(/this may be out of date/)).toBeTruthy()

    const retry = screen.getByRole('button', { name: 'Try again' })
    retry.focus()
    fireEvent.click(retry)
    await waitFor(() => expect(server.calls(STATUS)).toHaveLength(3))
    await screen.findByText(/this may be out of date/)
    expect(screen.getByText('Your payment went through.')).toBeTruthy()
    expect(document.activeElement).toBe(retry)

    server.answer(STATUS, active)
    fireEvent.click(retry)
    const status = await screen.findByText('Active')
    expect(screen.queryByText(/out of date|Your payment went through/)).toBeNull()
    expect(document.activeElement).not.toBe(document.body)
    expect(document.activeElement?.contains(status)).toBe(true)
  })

  it('keeps the focus on the card when trying again shows that nothing changed', async () => {
    const server = open(none)
    const button = await screen.findByRole('button', { name: 'Subscribe for a year' })
    server.answer(STATUS, new Failure(503))
    server.answer(CHECKOUT, new Failure(409, { message: 'You can renew from 12 Dec 2027.' }))
    fireEvent.click(button)
    const retry = await screen.findByRole('button', { name: 'Try again' })
    server.answer(STATUS, none)
    retry.focus()
    fireEvent.click(retry)
    await waitFor(() => expect(screen.queryByText(/out of date/)).toBeNull())
    expect(screen.getByText('You can renew from 12 Dec 2027.')).toBeTruthy()
    expect(document.activeElement?.contains(button)).toBe(true)
    expect(document.activeElement).not.toBe(document.body)
  })

  it('keeps "Confirming your payment" when Check again fails', async () => {
    const server = open({ ...none, status: 'PROCESSING' })
    await screen.findByText('Confirming your payment')
    server.answer(STATUS, new Failure(503))
    press('Check again')
    expect(await screen.findByText(/this may be out of date/)).toBeTruthy()
    expect(screen.getByText('Confirming your payment')).toBeTruthy()
  })

  it('doesn’t bring an old message back when the subscription changes again', async () => {
    const server = open(none)
    const button = await screen.findByRole('button', { name: 'Subscribe for a year' })
    server.answer(STATUS, { ...none, status: 'PROCESSING' })
    server.answer(CHECKOUT, new Failure(409, { message: 'Still being confirmed.' }))
    fireEvent.click(button)
    await screen.findByText('Confirming your payment')

    server.answer(STATUS, none)
    press('Check again')
    expect(await screen.findByRole('button', { name: 'Subscribe for a year' })).toBeTruthy()
    expect(screen.queryByText('Still being confirmed.')).toBeNull()
  })
})

describe('Partner network on the profile page (PP-PMS-S01)', () => {
  it('shows the status and the active period', async () => {
    open(active, <PartnerNetworkSummary />)
    expect(await screen.findByText('Active')).toBeTruthy()
    expect(screen.getByText(/Active period/).textContent).toMatch(/1 Jun 2026.*31 May 2027/)
  })

  it('uses the same words as the subscription page near the end, and once ended', async () => {
    open({ ...active, endsAt: '2026-12-24' }, <PartnerNetworkSummary />)
    expect(await screen.findByText('Active, ends in 1 day')).toBeTruthy()
    cleanup()
    open(
      { ...active, active: false, status: 'EXPIRED', endsAt: '2026-11-30' },
      <PartnerNetworkSummary />,
    )
    expect((await screen.findByText('30 Nov 2026')).parentElement?.textContent).toMatch(/^Ended/)
    expect(screen.queryByText(/Active period/)).toBeNull()
  })
})

import { describe, expect, it } from 'vitest'
import { daysLeft, inRenewalWindow } from '../hooks/usePartnerNetwork'
import type { PartnerNetwork } from '../services/subscriptionService'
import { formatFee, formatPeriod, nextPeriodStart, periodEnd, yearUsed } from './format'

const today = '2026-12-13'
const network = (endsAt: string | null, active = true): PartnerNetwork => ({
  status: active ? 'ACTIVE' : 'EXPIRED',
  active,
  startedAt: '2025-12-12',
  endsAt,
  annualFee: 200,
  currency: 'USD',
  renewFrom: null,
})

describe('formatFee', () => {
  it('spells out the currency code', () => {
    expect(formatFee(200, 'USD')).toBe('USD 200.00')
  })
})

describe('paid years', () => {
  it('starts the next year the day after the current one ends', () => {
    expect(nextPeriodStart('2026-12-11')).toBe('2026-12-12')
  })

  it('ends a year one day before the same date next year', () => {
    expect(periodEnd('2026-12-12')).toBe('2027-12-11')
  })

  it('shows a period with an en dash', () => {
    expect(formatPeriod('2026-12-12', '2027-12-11')).toBe('12 Dec 2026 – 11 Dec 2027')
  })
})

describe('days left and the renewal window', () => {
  it('counts whole days, never below 0', () => {
    expect(daysLeft(network('2026-12-25'), today)).toBe(12)
    expect(daysLeft(network('2026-12-13'), today)).toBe(0)
    expect(daysLeft(network('2026-12-01'), today)).toBe(0)
  })

  it('has no days left when not active', () => {
    expect(daysLeft(network('2026-12-25', false), today)).toBeNull()
  })

  it('opens renewing 30 days before the end', () => {
    expect(inRenewalWindow(network('2027-01-12'), today)).toBe(true)
    expect(inRenewalWindow(network('2027-01-13'), today)).toBe(false)
  })

  it('counts the days of the current year used, for the bar', () => {
    // Year 26 Dec 2025 – 25 Dec 2026 (365 days); on 13 Dec 2026, 353 days used, 12 to go after today.
    expect(yearUsed('2026-12-25', null, today)).toEqual({
      used: 353,
      total: 365,
      aheadPaid: false,
    })
    // First day of the year.
    expect(yearUsed('2027-12-12', null, today)).toEqual({ used: 1, total: 365, aheadPaid: false })
    // A leap year has 366 days.
    expect(yearUsed('2028-03-01', null, '2027-06-01').total).toBe(366)
    // A year that starts on 1 March and ends on 29 February.
    expect(yearUsed('2028-02-29', null, '2027-03-01')).toEqual({
      used: 1,
      total: 366,
      aheadPaid: false,
    })
  })

  it('starts a first year on 29 February, not on 1 March', () => {
    const leap = (day: string, endsAt = '2029-02-28') => yearUsed(endsAt, '2028-02-29', day)
    expect(leap('2028-02-29')).toEqual({ used: 1, total: 366, aheadPaid: false })
    expect(leap('2029-02-28')).toEqual({ used: 366, total: 366, aheadPaid: false })
    // Renewed early: still the first year, then the second one from 1 March.
    expect(leap('2029-02-10', '2030-02-28')).toEqual({ used: 348, total: 366, aheadPaid: true })
    expect(leap('2029-03-01', '2030-02-28')).toEqual({ used: 1, total: 365, aheadPaid: false })
  })

  it('measures the year that holds today after an early renewal', () => {
    // Paid until 25 Dec 2027 on 13 Dec 2026: the current year ends 25 Dec 2026, the next is already paid.
    expect(yearUsed('2027-12-25', null, today)).toEqual({
      used: 353,
      total: 365,
      aheadPaid: true,
    })
    expect(yearUsed('2026-12-25', null, today).aheadPaid).toBe(false)
  })
})

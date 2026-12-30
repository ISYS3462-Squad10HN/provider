import { describe, expect, it } from 'vitest'
import { daysLeft, inRenewalWindow } from '../hooks/usePartnerNetwork'
import type { PartnerNetwork } from '../services/subscriptionService'
import { formatFee, formatPeriod, nextPeriodStart, periodEnd, yearUsed } from './format'

const now = Date.parse('2026-12-13T09:00:00Z')
const network = (endsAt: string | null, active = true): PartnerNetwork => ({
  status: active ? 'ACTIVE' : 'EXPIRED',
  active,
  startedAt: '2025-12-12T12:00:00Z',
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
    expect(nextPeriodStart('2026-12-11T12:00:00Z')).toBe('2026-12-12T12:00:00.000Z')
  })

  it('ends a year one day before the same date next year', () => {
    expect(periodEnd('2026-12-12T12:00:00Z')).toBe('2027-12-11T12:00:00.000Z')
  })

  it('shows a period with an en dash', () => {
    expect(formatPeriod('2026-12-12T12:00:00Z', '2027-12-11T12:00:00Z')).toBe(
      '12 Dec 2026 – 11 Dec 2027',
    )
  })
})

describe('days left and the renewal window', () => {
  it('counts remaining UTC calendar days, never below 0', () => {
    expect(daysLeft(network('2026-12-25T12:00:00Z'), now)).toBe(12)
    expect(daysLeft(network('2026-12-13T12:00:00Z'), now)).toBe(0)
    expect(daysLeft(network('2026-12-01T12:00:00Z'), now)).toBe(0)
  })

  it('has no days left when not active', () => {
    expect(daysLeft(network('2026-12-25T12:00:00Z', false), now)).toBeNull()
  })

  it('opens renewing 30 days before the end', () => {
    expect(inRenewalWindow(network('2027-01-12T08:00:00Z'), now)).toBe(true)
    expect(inRenewalWindow(network('2027-01-14T12:00:00Z'), now)).toBe(false)
  })

  it('counts the days of the current year used, for the bar', () => {
    // Year 26 Dec 2025 – 25 Dec 2026 (365 days); on 13 Dec 2026, 353 days used, 12 to go after today.
    expect(yearUsed('2026-12-25T12:00:00Z', now)).toEqual({
      used: 353,
      total: 365,
      aheadPaid: false,
    })
    expect(
      yearUsed('2026-12-25T12:00:00Z', now).used + daysLeft(network('2026-12-25T12:00:00Z'), now)!,
    ).toBe(365)
    // First day of the year.
    expect(yearUsed('2027-12-12T12:00:00Z', now)).toEqual({ used: 1, total: 365, aheadPaid: false })
    // A leap year has 366 days.
    expect(yearUsed('2028-03-01T12:00:00Z', Date.parse('2027-06-01T09:00:00Z')).total).toBe(366)
  })

  it('measures the year that holds today after an early renewal', () => {
    // Paid until 25 Dec 2027 on 13 Dec 2026: the current year ends 25 Dec 2026, the next is already paid.
    expect(yearUsed('2027-12-25T12:00:00Z', now)).toEqual({
      used: 353,
      total: 365,
      aheadPaid: true,
    })
    expect(yearUsed('2026-12-25T12:00:00Z', now).aheadPaid).toBe(false)
  })
})

import { describe, expect, it } from 'vitest'
import { formatDate, formatDateRange, formatMoney, plural } from './format'

describe('formatMoney', () => {
  it('shows yen and won without decimals', () => {
    expect(formatMoney(43200, 'JPY')).toBe('¥43,200')
    expect(formatMoney(412000, 'KRW')).toBe('₩412,000')
  })

  it('shows dollars with cents (Partner network price)', () => {
    expect(formatMoney(200, 'USD')).toBe('$200.00')
  })
})

describe('dates', () => {
  it('writes day, short month and year', () => {
    expect(formatDate('2027-01-12T03:00:00Z')).toBe('12 Jan 2027')
  })

  it('shares the month in a range within one month (en dash with spaces, DESIGN.md §10)', () => {
    // Intl puts thin spaces around the dash; compare them as plain spaces.
    const range = formatDateRange('2027-01-12T03:00:00Z', '2027-01-15T03:00:00Z')
    expect(range.replace(/\s/g, ' ')).toBe('12 – 15 Jan 2027')
  })
})

describe('plural', () => {
  it('uses the singular for one and the plural otherwise', () => {
    expect(plural(1, 'room')).toBe('1 room')
    expect(plural(0, 'room')).toBe('0 rooms')
    expect(plural(2, 'child', 'children')).toBe('2 children')
  })

  it('groups thousands', () => {
    expect(plural(1200, 'room')).toBe('1,200 rooms')
  })
})

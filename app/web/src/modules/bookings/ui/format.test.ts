import { describe, expect, it } from 'vitest'
import { formatGuests, formatWhen, nightsBetween, shortBookingId } from './format'

describe('booking formats', () => {
  it('shows the leading segment after the prefix of a booking ID in lists', () => {
    expect(shortBookingId('bkg-88990011-2233-4455-6677-8899aabbccdd')).toBe('bkg-88990011…')
  })

  it('counts nights between check-in and check-out', () => {
    expect(nightsBetween('2027-01-12T15:00:00Z', '2027-01-15T15:00:00Z')).toBe(3)
  })

  it('lists adults and leaves out zero children', () => {
    expect(formatGuests(2, 0)).toBe('2 adults')
    expect(formatGuests(1, 1)).toBe('1 adult, 1 child')
  })

  it('says Today and Yesterday for recent requests', () => {
    const now = new Date(2027, 0, 12, 18, 0)
    expect(formatWhen(new Date(2027, 0, 12, 9, 41).toISOString(), now)).toBe('Today 09:41')
    expect(formatWhen(new Date(2027, 0, 11, 22, 3).toISOString(), now)).toBe('Yesterday 22:03')
    expect(formatWhen(new Date(2027, 0, 8, 14, 0).toISOString(), now)).toBe('8 Jan 14:00')
  })
})

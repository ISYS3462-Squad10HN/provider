import { describe, expect, it } from 'vitest'
import { msToMarketMidnight } from './day'

describe('the time until midnight in Japan and Korea', () => {
  it.each([
    ['one second before', '2027-01-09T14:59:59Z', 1_000],
    ['at midnight: the whole new day', '2027-01-09T15:00:00Z', 86_400_000],
    ['at 09:00 there, midnight UTC', '2027-01-10T00:00:00Z', 15 * 3_600_000],
  ])('%s', (_, now, left) => {
    expect(msToMarketMidnight(Date.parse(now))).toBe(left)
  })
})

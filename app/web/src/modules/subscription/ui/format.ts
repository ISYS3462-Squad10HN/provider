// Money and periods for the Partner network screens. Pure functions, so they are unit-tested.
import { addDays, addYears, daysBetween } from '@/shared/day'
import { formatDate, LOCALE, plural } from '@/shared/format'

/**
 * "USD 200.00": the fee is in US dollars while room prices are in yen or won, so the code is spelled out
 * (a bare "$" could be read as another dollar).
 */
export const formatFee = (amount: number, currency: string) =>
  new Intl.NumberFormat(LOCALE, { style: 'currency', currency, currencyDisplay: 'code' })
    .format(amount)
    .replace(/ /g, ' ')

/** "ends in 12 days"; "ends today" on the last paid day. */
export const endsIn = (days: number) =>
  days === 0 ? 'ends today' : `ends in ${plural(days, 'day')}`

/** The first day of the next paid year: the day after the current one ends (renewing early loses no days). */
export const nextPeriodStart = (endsAt: string) => addDays(endsAt, 1)

/** The last day of a paid year that starts on `start`: one year later, minus a day. */
export const periodEnd = (start: string) => addDays(addYears(start, 1), -1)

/** "12 Dec 2026 – 11 Dec 2027" */
export const formatPeriod = (start: string, end: string) =>
  `${formatDate(start)} – ${formatDate(end)}`

/**
 * Days of the current paid year used so far, today included, and its length (365 or 366), for the year bar
 * (round 24 C). Paid years run back from `endsAt` one year at a time; the current one is the year that holds
 * today. After an early renewal `endsAt` is a year further on, so the current year is the one before the last
 * (`aheadPaid`). A first year from 29 February ends on the 28th, so going back gives 1 March: then the real first paid
 * day (`startedAt`) is its start.
 */
export function yearUsed(endsAt: string, startedAt: string | null, today: string) {
  let next = nextPeriodStart(endsAt)
  let aheadPaid = false
  // A few years back at most: a provider can only renew within 30 days of the end.
  for (let step = 0; ; step++) {
    const start = startedAt && addYears(startedAt, 1) === next ? startedAt : addYears(next, -1)
    if (start <= today || step === 5) {
      const total = daysBetween(start, next)
      const used = Math.min(total, Math.max(0, daysBetween(start, today) + 1))
      return { used, total, aheadPaid }
    }
    next = start
    aheadPaid = true
  }
}

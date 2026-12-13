// Money and periods for the Partner network screens. Pure functions, so they are unit-tested.
import { formatDate, LOCALE } from '@/shared/format'

/**
 * "USD 200.00": the fee is in US dollars while room prices are in yen or won, so the code is spelled out
 * (a bare "$" could be read as another dollar).
 */
export const formatFee = (amount: number, currency: string) =>
  new Intl.NumberFormat(LOCALE, { style: 'currency', currency, currencyDisplay: 'code' })
    .format(amount)
    .replace(/ /g, ' ')

const DAY_MS = 86_400_000

/** The first day of the next paid year: the day after the current one ends (renewing early loses no days). */
export const nextPeriodStart = (endsAt: string) =>
  new Date(Date.parse(endsAt) + DAY_MS).toISOString()

/** The last day of a paid year that starts on `start`: one year later, minus a day. */
export function periodEnd(start: string) {
  const d = new Date(start)
  d.setUTCFullYear(d.getUTCFullYear() + 1)
  return new Date(d.getTime() - DAY_MS).toISOString()
}

/** "12 Dec 2026 – 11 Dec 2027" */
export const formatPeriod = (start: string, end: string) =>
  `${formatDate(start)} – ${formatDate(end)}`

/**
 * Days of the current paid year used so far, and its length (365 or 366), for the year bar (round 24 C).
 * The current year runs from the day after the same date a year before `endsAt` up to `endsAt`.
 */
export function yearUsed(endsAt: string, now = Date.now()) {
  const start = new Date(endsAt)
  start.setUTCFullYear(start.getUTCFullYear() - 1)
  const startMs = start.getTime() + DAY_MS
  const total = Math.round((Date.parse(endsAt) - startMs) / DAY_MS) + 1
  // Whole calendar days (UTC), so the time of day never shifts the count.
  const dayOf = (ms: number) => Math.floor(ms / DAY_MS)
  const used = Math.min(total, Math.max(0, dayOf(now) - dayOf(startMs) + 1))
  return { used, total }
}

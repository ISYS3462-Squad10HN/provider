// Plain dates (`yyyy-mm-dd`): a day in the branch's country, without a time. Pure functions on the text itself,
// so neither the browser's time zone nor the time of day moves a date.
const DAY_MS = 86_400_000

const toDay = (date: Date) => date.toISOString().slice(0, 10)

/** Today in Japan and Korea, which share one time zone without summer time. */
export const marketToday = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' })

const MARKET_OFFSET_MS = 9 * 3_600_000

/** Milliseconds until the next day starts in Japan and Korea. */
export const msToMarketMidnight = (now = Date.now()) => DAY_MS - ((now + MARKET_OFFSET_MS) % DAY_MS)

/** Nights from one day to the next: 0 for the same day, negative when `to` is earlier. */
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS)

export const addDays = (day: string, days: number) =>
  toDay(new Date(Date.parse(day) + days * DAY_MS))

/** The same date in another year; 29 February becomes 1 March. */
export function addYears(day: string, years: number) {
  const date = new Date(day)
  date.setUTCFullYear(date.getUTCFullYear() + years)
  return toDay(date)
}

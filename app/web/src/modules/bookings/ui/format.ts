// UI text is English with day-month order, as in the lo-fi (12–15 Jan 2027).
const LOCALE = 'en-GB'

const dayFormat = new Intl.DateTimeFormat(LOCALE, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})
const shortDay = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short' })
const timeFormat = new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit' })

export const formatDate = (iso: string) => dayFormat.format(new Date(iso))

/** 12–15 Jan 2027; 30 Jan – 2 Feb 2027. */
export const formatStay = (checkIn: string, checkOut: string) =>
  dayFormat.formatRange(new Date(checkIn), new Date(checkOut))

export const nightsBetween = (checkIn: string, checkOut: string) =>
  Math.round((Date.parse(checkOut) - Date.parse(checkIn)) / 86_400_000)

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export const formatGuests = (adults: number, children: number) =>
  [plural(adults, 'adult'), children ? plural(children, 'child', 'children') : null]
    .filter(Boolean)
    .join(', ')

export const formatMoney = (amount: number, currency: string) =>
  new Intl.NumberFormat('en', { style: 'currency', currency }).format(amount)

/** Today 09:41 · Yesterday 22:03 · 8 Dec 14:00 */
export function formatWhen(iso: string, now = new Date()) {
  const date = new Date(iso)
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const time = timeFormat.format(date)
  if (date.getTime() >= startOfToday) return `Today ${time}`
  if (date.getTime() >= startOfToday - 86_400_000) return `Yesterday ${time}`
  return `${shortDay.format(date)} ${time}`
}

/** Lists show the last 8 characters of the booking ID; the panel shows all of it. */
export const shortBookingId = (id: string) => `…${id.slice(-8)}`

/** "Deluxe twin" for one room, "Standard double ×2" for more. */
export const roomLabel = (b: { roomName: string; roomCount: number }) =>
  b.roomCount > 1 ? `${b.roomName} ×${b.roomCount}` : b.roomName

/** "AT" for Aiko Tanaka; the first character for names in kanji, kana or Hangul ("山"). */
export function guestInitials(name: string) {
  const words = name.trim().split(/\s+/)
  if (/^[A-Za-z]/.test(words[0] ?? '')) {
    return words
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join('')
  }
  return Array.from(name.trim())[0] ?? ''
}

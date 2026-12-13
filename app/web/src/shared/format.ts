// Numbers, money and dates for every module: English with day-month order (12 Jan 2027), DESIGN.md §10.
export const LOCALE = 'en-GB'

const dayFormat = new Intl.DateTimeFormat(LOCALE, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

export const formatDate = (iso: string) => dayFormat.format(new Date(iso))

/** 12–15 Jan 2027; 30 Jan – 2 Feb 2027. */
export const formatDateRange = (from: string, to: string) =>
  dayFormat.formatRange(new Date(from), new Date(to))

/** ¥43,200 · ₩412,000 · $200.00: the currency's own number of decimals. */
export const formatMoney = (amount: number, currency: string) =>
  new Intl.NumberFormat('en', { style: 'currency', currency }).format(amount)

/** "Sakura Stay Co." → "SS": the account circle and the empty logo tile. */
export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter((word) => /^[\p{L}\p{N}]/u.test(word))
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join('')
}

export const plural = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString('en')} ${n === 1 ? one : many}`

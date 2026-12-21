// W-12's search form: what the URL holds, the checks before searching, and the short summary. Pure, so unit-tested.
import { formatDateRange, plural } from '@/shared/format'
import type {
  Amenity,
  CountryCode,
  ProviderCategory,
  RoomSearchQuery,
  RoomType,
  Stay,
} from '../services/catalogueService'

/** The contract's limit for the search term (RoomSearchRequest q). */
export const TERM_MAX = 128

/** Longest stay one search covers: 30 nights, check-out night not counted (CP–PP decision #22, 20 Dec). */
export const NIGHTS_MAX = 30

/** The form as typed: numbers stay text until they pass the checks. */
export interface SearchDraft {
  q: string
  cityId: string
  checkIn: string
  checkOut: string
  adults: string
  children: string
  rooms: string
  categories: ProviderCategory[]
  roomTypes: RoomType[]
  amenities: Amenity[]
}

export type SearchErrors = Partial<
  Record<'q' | 'cityId' | 'checkIn' | 'checkOut' | 'adults' | 'children' | 'rooms', string>
>

/** yyyy-mm-dd in the browser's own time zone. */
export function isoDay(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function addDays(day: string, days: number) {
  const [y, m, d] = day.split('-').map(Number)
  return isoDay(new Date(y, m - 1, d + days))
}

/** Nights between two yyyy-mm-dd days (counted in UTC, so a daylight-saving change can't shift it). */
export function nightsBetween(checkIn: string, checkOut: string) {
  const utc = (day: string) => {
    const [y, m, d] = day.split('-').map(Number)
    return Date.UTC(y, m - 1, d)
  }
  return Math.round((utc(checkOut) - utc(checkIn)) / 86_400_000)
}

const CATEGORY_VALUES: ProviderCategory[] = ['RESORT', 'HOTEL', 'MOTEL_HOSTEL', 'HOMESTAY']
const ROOM_TYPE_VALUES: RoomType[] = ['SINGLE_BED', 'TWIN_BED', 'DOUBLE_BED', 'BUNK_BED']
const AMENITY_VALUES: Amenity[] = ['FREE_WIFI', 'KITCHEN', 'WASHING_MACHINE', 'PETS_ALLOWED']

/** Keeps only known values, in their usual order, so a hand-edited URL can't send anything else. */
function readList<V extends string>(raw: string | null, known: V[]): V[] {
  const chosen = new Set((raw ?? '').split(','))
  return known.filter((value) => chosen.has(value))
}

/** Tomorrow to the day after, 2 adults, 1 room: a typical stay to start from. */
export function emptyDraft(today: string): SearchDraft {
  return {
    q: '',
    cityId: '',
    checkIn: addDays(today, 1),
    checkOut: addDays(today, 2),
    adults: '2',
    children: '0',
    rooms: '1',
    categories: [],
    roomTypes: [],
    amenities: [],
  }
}

/** The form's values from the URL; anything missing falls back to the empty form. */
export function draftFromParams(params: URLSearchParams, today: string): SearchDraft {
  const empty = emptyDraft(today)
  const text = (key: string, fallback: string) => params.get(key) ?? fallback
  return {
    q: text('q', ''),
    cityId: text('city', ''),
    checkIn: text('in', empty.checkIn),
    checkOut: text('out', empty.checkOut),
    adults: text('adults', empty.adults),
    children: text('children', empty.children),
    rooms: text('rooms', empty.rooms),
    categories: readList(params.get('category'), CATEGORY_VALUES),
    roomTypes: readList(params.get('type'), ROOM_TYPE_VALUES),
    amenities: readList(params.get('amenity'), AMENITY_VALUES),
  }
}

/** The URL for a search; empty values are left out so links stay short. */
export function draftToParams(draft: SearchDraft): URLSearchParams {
  const params = new URLSearchParams()
  const set = (key: string, value: string) => {
    if (value.trim() !== '') params.set(key, value.trim())
  }
  set('q', draft.q)
  set('city', draft.cityId)
  set('in', draft.checkIn)
  set('out', draft.checkOut)
  set('adults', draft.adults)
  set('children', draft.children)
  set('rooms', draft.rooms)
  set('category', draft.categories.join(','))
  set('type', draft.roomTypes.join(','))
  set('amenity', draft.amenities.join(','))
  return params
}

const wholeNumber = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text) : null)

export function validateSearch(draft: SearchDraft, today: string): SearchErrors {
  const errors: SearchErrors = {}
  if (draft.q.trim().length > TERM_MAX) errors.q = `Use ${TERM_MAX} characters or fewer.`
  if (!draft.cityId) errors.cityId = 'Choose a city.'

  const isDay = (text: string) => /^\d{4}-\d{2}-\d{2}$/.test(text)
  if (!isDay(draft.checkIn)) errors.checkIn = 'Choose a check-in date.'
  else if (draft.checkIn < today) errors.checkIn = "Check-in can't be in the past."
  if (!isDay(draft.checkOut)) errors.checkOut = 'Choose a check-out date.'
  else if (isDay(draft.checkIn) && draft.checkOut <= draft.checkIn)
    errors.checkOut = 'Check-out must be after check-in.'
  else if (isDay(draft.checkIn) && nightsBetween(draft.checkIn, draft.checkOut) > NIGHTS_MAX)
    errors.checkOut = `Search up to ${NIGHTS_MAX} nights at a time.`

  const adults = wholeNumber(draft.adults)
  const children = wholeNumber(draft.children)
  const rooms = wholeNumber(draft.rooms)
  if (adults === null || adults < 1) errors.adults = 'At least 1 adult.'
  if (children === null) errors.children = 'Enter 0 or more.'
  if (rooms === null || rooms < 1) errors.rooms = 'At least 1 room.'
  else if (adults !== null && children !== null && rooms > adults + children)
    errors.rooms = 'More rooms than guests.'
  return errors
}

/** The search to run, or null while the form has a problem (the URL may have been edited by hand). */
export function toQuery(
  draft: SearchDraft,
  today: string,
  countryOf: (cityId: string) => CountryCode | undefined,
): RoomSearchQuery | null {
  const countryCode = countryOf(draft.cityId)
  if (!countryCode || Object.keys(validateSearch(draft, today)).length > 0) return null
  return {
    q: draft.q.trim(),
    countryCode,
    cityId: draft.cityId,
    checkIn: draft.checkIn,
    checkOut: draft.checkOut,
    adults: Number(draft.adults),
    children: Number(draft.children),
    rooms: Number(draft.rooms),
    categories: draft.categories,
    roomTypes: draft.roomTypes,
    amenities: draft.amenities,
  }
}

export const filterCount = (draft: SearchDraft) =>
  draft.categories.length + draft.roomTypes.length + draft.amenities.length

/** "2 adults, 1 child" */
export function guestsText(adults: number, children: number) {
  return children > 0
    ? `${plural(adults, 'adult')}, ${plural(children, 'child', 'children')}`
    : plural(adults, 'adult')
}

/** The phone's one-line button: "Osaka · 12–15 Jan 2027 · 2 adults · Filters (2)". */
export function searchSummary(draft: SearchDraft, cityName: string | undefined) {
  const parts = [cityName ?? 'Choose a city']
  if (draft.checkIn && draft.checkOut && draft.checkOut > draft.checkIn)
    parts.push(formatDateRange(draft.checkIn, draft.checkOut))
  const adults = wholeNumber(draft.adults)
  const children = wholeNumber(draft.children)
  if (adults !== null && children !== null) parts.push(guestsText(adults, children))
  const filters = filterCount(draft)
  parts.push(filters > 0 ? `Filters (${filters})` : 'Filters')
  return parts.join(' · ')
}

/** "12–15 Jan 2027, 2 adults, 1 room": the stay under W-13's title. */
export function stayText(stay: Stay) {
  return `${formatDateRange(stay.checkIn, stay.checkOut)}, ${guestsText(stay.adults, stay.children)}, ${plural(stay.rooms, 'room')}`
}

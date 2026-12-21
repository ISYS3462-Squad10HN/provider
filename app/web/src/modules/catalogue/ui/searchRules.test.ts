import { describe, expect, it } from 'vitest'
import {
  addDays,
  draftFromParams,
  draftToParams,
  emptyDraft,
  nightsBetween,
  searchSummary,
  toQuery,
  validateSearch,
  type SearchDraft,
} from './searchRules'

const today = '2027-01-10'
const draft = (over: Partial<SearchDraft> = {}): SearchDraft => ({
  ...emptyDraft(today),
  cityId: 'ct-osaka',
  ...over,
})
const countryOf = (id: string) => (id === 'ct-osaka' ? ('JP' as const) : undefined)

describe('room search rules', () => {
  it('starts from tomorrow for one night, 2 adults, 1 room', () => {
    expect(emptyDraft(today)).toMatchObject({
      checkIn: '2027-01-11',
      checkOut: '2027-01-12',
      adults: '2',
      children: '0',
      rooms: '1',
    })
    expect(addDays('2027-01-31', 1)).toBe('2027-02-01')
  })

  it('round-trips through the URL and drops unknown filter values', () => {
    const start = draft({ q: 'free wifi', categories: ['HOMESTAY'], amenities: ['FREE_WIFI'] })
    const params = draftToParams(start)
    expect(draftFromParams(params, today)).toEqual(start)

    params.set('category', 'HOMESTAY,CASTLE')
    expect(draftFromParams(params, today).categories).toEqual(['HOMESTAY'])
  })

  it('checks the city, dates, guests and rooms', () => {
    expect(validateSearch(draft(), today)).toEqual({})
    expect(validateSearch(draft({ cityId: '' }), today).cityId).toBe('Choose a city.')
    expect(validateSearch(draft({ checkIn: '2027-01-09' }), today).checkIn).toBe(
      "Check-in can't be in the past.",
    )
    expect(
      validateSearch(draft({ checkIn: '2027-01-12', checkOut: '2027-01-12' }), today).checkOut,
    ).toBe('Check-out must be after check-in.')
    // 30 nights is the most one search covers; the check-out night doesn't count.
    expect(
      validateSearch(draft({ checkIn: '2027-01-12', checkOut: '2027-02-11' }), today).checkOut,
    ).toBeUndefined()
    expect(
      validateSearch(draft({ checkIn: '2027-01-12', checkOut: '2027-02-12' }), today).checkOut,
    ).toBe('Search up to 30 nights at a time.')
    // Across the end of daylight saving (Europe/US): still counted as whole nights.
    expect(nightsBetween('2027-10-20', '2027-11-19')).toBe(30)
    expect(validateSearch(draft({ adults: '0' }), today).adults).toBe('At least 1 adult.')
    expect(validateSearch(draft({ children: '-1' }), today).children).toBe('Enter 0 or more.')
    expect(validateSearch(draft({ rooms: '3' }), today).rooms).toBe('More rooms than guests.')
    expect(validateSearch(draft({ q: 'x'.repeat(129) }), today).q).toBeDefined()
  })

  it('builds the query only when the form is right and the city is known', () => {
    expect(toQuery(draft({ q: '  homestay ' }), today, countryOf)).toMatchObject({
      q: 'homestay',
      countryCode: 'JP',
      adults: 2,
      rooms: 1,
    })
    expect(toQuery(draft({ rooms: '0' }), today, countryOf)).toBeNull()
    expect(toQuery(draft({ cityId: 'ct-hanoi' }), today, countryOf)).toBeNull()
  })

  it('sums the search up in one line for phones', () => {
    const text = searchSummary(
      draft({
        checkIn: '2027-01-12',
        checkOut: '2027-01-15',
        children: '1',
        amenities: ['KITCHEN'],
      }),
      'Osaka',
    )
    expect(text).toMatch(/^Osaka · 12\s?–\s?15 Jan 2027 · 2 adults, 1 child · Filters \(1\)$/)
  })
})

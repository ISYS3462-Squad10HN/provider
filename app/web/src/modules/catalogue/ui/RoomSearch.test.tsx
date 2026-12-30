import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { HttpError } from '@/shared/http/httpClient'
import { useSessionStore } from '@/shared/stores/sessionStore'
import {
  catalogueService,
  type ProviderRooms,
  type SearchPage,
  type SearchResult,
} from '../services/catalogueService'
import { addDays, isoDay } from './searchRules'
import { ProviderRoomsScreen } from './ProviderRoomsScreen'
import { RoomSearchScreen } from './RoomSearchScreen'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const checkIn = addDays(isoDay(new Date()), 7)
const stay = `in=${checkIn}&out=${addDays(checkIn, 3)}&adults=2&children=0&rooms=1`

const result = (id: string, name: string): SearchResult => ({
  providerId: id,
  providerName: name,
  category: 'HOMESTAY',
  logoUrl: null,
  city: 'Osaka',
  countryCode: 'JP',
  roomTypes: ['DOUBLE_BED'],
  amenities: ['FREE_WIFI'],
  roomsFree: 5,
  fromPrice: 9800,
  currency: 'JPY',
})

const page = (items: SearchResult[], nextCursor: string | null, partial = false): SearchPage => ({
  items,
  nextCursor,
  partial,
})

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/room-search" element={<RoomSearchScreen />} />
          <Route path="/room-search/providers/:providerId" element={<ProviderRoomsScreen />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const noRatings = { overall: null, count: 0, service: null, friendliness: null, room: null }
const rated = { overall: 4.6, count: 52, service: 4.7, friendliness: 4.8, room: 4.4 }
let ratings: MockInstance<typeof catalogueService.ratings>

beforeEach(() => {
  ratings = vi
    .spyOn(catalogueService, 'ratings')
    .mockImplementation(async (ids) =>
      Object.fromEntries(ids.map((id) => [id, id === 'prv-tenma' ? noRatings : rated])),
    )
  vi.spyOn(catalogueService, 'cities').mockImplementation(async (country) =>
    country === 'JP' ? [{ id: 'ct-osaka', name: 'Osaka' }] : [{ id: 'ct-seoul', name: 'Seoul' }],
  )
  useSessionStore.setState({
    accessToken: 't',
    provider: { id: 'prov-sakura', email: 'a@b.jp', companyName: 'Sakura Stay Co.' },
  })
})

describe('W-12 room search', () => {
  it('runs the search in the URL, marks your own result and links to its rooms', async () => {
    const search = vi
      .spyOn(catalogueService, 'searchRooms')
      .mockResolvedValue(
        page([result('prov-sakura', 'Sakura Stay Co.'), result('prv-tenma', 'Tenma House')], null),
      )
    renderAt(`/room-search?city=ct-osaka&${stay}&amenity=FREE_WIFI`)

    expect(await screen.findByText('2 providers. Best matches first.')).toBeTruthy()
    expect(search).toHaveBeenCalledWith(
      expect.objectContaining({ cityId: 'ct-osaka', countryCode: 'JP', amenities: ['FREE_WIFI'] }),
      null,
    )
    expect(screen.getByText('You')).toBeTruthy()
    expect(await screen.findByText('No reviews yet')).toBeTruthy()
    expect(screen.getByText('(52 reviews)')).toBeTruthy()
    expect(ratings).toHaveBeenCalledWith(['prov-sakura', 'prv-tenma'])
    expect(screen.getByRole('link', { name: 'Tenma House' }).getAttribute('href')).toBe(
      `/room-search/providers/prv-tenma?city=ct-osaka&${stay}&amenity=FREE_WIFI`,
    )
  })

  it('shows the results before their ratings, and doesn’t say “no reviews” when those can’t be read', async () => {
    let fail: (error: Error) => void = () => undefined
    ratings.mockImplementation(() => new Promise((_, reject) => (fail = reject)))
    vi.spyOn(catalogueService, 'searchRooms').mockResolvedValue(
      page([result('prv-1', 'Kansai Stays')], null),
    )
    renderAt(`/room-search?city=ct-osaka&${stay}`)
    expect(await screen.findByText('Kansai Stays')).toBeTruthy()
    expect(screen.getByText('Loading rating…')).toBeTruthy()

    fail(new HttpError(503, {}))
    expect(await screen.findByText('Rating unavailable')).toBeTruthy()
    expect(screen.queryByText('No reviews yet')).toBeNull()
    expect(ratings).toHaveBeenCalledTimes(1)
  })

  it('loads the next page when the end of the list comes into view', async () => {
    let seen: IntersectionObserverCallback = () => {}
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: IntersectionObserverCallback) {
          seen = callback
        }
        observe() {}
        disconnect() {}
      },
    )
    vi.spyOn(catalogueService, 'searchRooms').mockImplementation(async (_query, cursor) =>
      cursor === null
        ? page([result('prv-1', 'Kansai Stays')], '1')
        : page([result('prv-2', 'Tenma House')], null),
    )
    renderAt(`/room-search?city=ct-osaka&${stay}`)

    expect(await screen.findByText('1 provider so far')).toBeTruthy()
    seen([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver)
    expect(await screen.findByText('2 providers')).toBeTruthy()
    expect(screen.getByText("That's every provider for this search.")).toBeTruthy()
  })

  it('says when results may be missing, and when nothing matches', async () => {
    vi.spyOn(catalogueService, 'searchRooms').mockResolvedValue(page([], null, true))
    renderAt(`/room-search?city=ct-osaka&${stay}`)
    expect(await screen.findByText(/some providers may be missing/)).toBeTruthy()
    expect(screen.queryByText('No providers match')).toBeNull()
  })

  it('shows an empty result, a city not covered, and an unavailable search', async () => {
    const search = vi.spyOn(catalogueService, 'searchRooms').mockResolvedValue(page([], null))
    renderAt(`/room-search?city=ct-osaka&${stay}`)
    expect(await screen.findByText('No providers match')).toBeTruthy()
    cleanup()

    search.mockRejectedValue(new HttpError(400, { errorCode: 'ERR_INVALID_LOCATION' }))
    renderAt(`/room-search?city=ct-osaka&${stay}`)
    expect(await screen.findByText("We don't cover that city yet")).toBeTruthy()
    cleanup()

    search.mockRejectedValue(new HttpError(503, {}))
    renderAt(`/room-search?city=ct-osaka&${stay}`)
    expect(await screen.findByText('Back in a moment')).toBeTruthy()
  })

  it("doesn't search with check-out before check-in, and says why", async () => {
    const search = vi.spyOn(catalogueService, 'searchRooms')
    renderAt('/room-search')
    const city = (await screen.findByLabelText(/City/)) as HTMLInputElement
    await waitFor(() => expect(city.disabled).toBe(false))
    fireEvent.change(city, { target: { value: 'Osaka' } })
    fireEvent.click(screen.getByRole('option', { name: /Osaka/ }))
    fireEvent.change(screen.getByLabelText(/Check-out/), { target: { value: checkIn } })
    fireEvent.change(screen.getByLabelText(/Check-in/), { target: { value: addDays(checkIn, 2) } })
    fireEvent.click(screen.getByRole('button', { name: 'Search rooms' }))
    expect(await screen.findByText('Check-out must be after check-in.')).toBeTruthy()
    expect(search).not.toHaveBeenCalled()
  })
})

describe('W-13 provider rooms', () => {
  const rooms: ProviderRooms = {
    providerId: 'prv-tenma',
    providerName: 'Tenma House',
    category: 'HOMESTAY',
    logoUrl: null,
    city: 'Osaka',
    countryCode: 'JP',
    rooms: [
      {
        id: 'r1',
        name: 'Garden double',
        type: 'DOUBLE_BED',
        amenities: ['FREE_WIFI', 'KITCHEN'],
        freeCount: 3,
        totalCount: 4,
        nightlyPrice: 9800,
        currency: 'JPY',
        photos: [
          { url: '/a.jpg', description: 'Bed by the window' },
          { url: '/b.jpg', description: '' },
        ],
        branchAddress: '1-2-3 Tenma, Kita-ku',
      },
    ],
  }

  it('shows the rooms free for the stay, the ratings, and links back to the same search', async () => {
    const load = vi.spyOn(catalogueService, 'providerRooms').mockResolvedValue(rooms)
    const comments = vi.spyOn(catalogueService, 'comments')
    ratings.mockResolvedValue({ 'prv-tenma': rated })
    renderAt(`/room-search/providers/prv-tenma?city=ct-osaka&${stay}`)

    expect(await screen.findByRole('heading', { name: 'Tenma House' })).toBeTruthy()
    expect(load).toHaveBeenCalledWith(
      'prv-tenma',
      { checkIn, checkOut: addDays(checkIn, 3), adults: 2, children: 0, rooms: 1 },
      'ct-osaka',
    )
    expect(screen.getByText('3 of 4 rooms free for these dates')).toBeTruthy()
    // One branch: its address goes in the header, next to the city.
    expect(screen.getByText(/1-2-3 Tenma, Kita-ku, Osaka, Japan/)).toBeTruthy()
    expect(screen.getByText(/For your stay:/)).toBeTruthy()
    expect(await screen.findByText('4.6')).toBeTruthy()
    // Comments are only shared with the provider they are about.
    expect(screen.queryByRole('heading', { name: 'Comments' })).toBeNull()
    expect(comments).not.toHaveBeenCalled()
    expect(screen.queryByText(/your own listing/)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Next photo of Garden double' }))
    expect(screen.getByRole('img', { name: 'Garden double, photo 2' })).toBeTruthy()

    const back = screen.getAllByRole('link', { name: /Room search/ })[0]
    expect(back.getAttribute('href')).toBe(`/room-search?city=ct-osaka&${stay}`)
  })

  it('tells no reviews yet from ratings that couldn’t be read', async () => {
    vi.spyOn(catalogueService, 'providerRooms').mockResolvedValue(rooms)
    ratings.mockResolvedValue({ 'prv-tenma': noRatings })
    renderAt(`/room-search/providers/prv-tenma?city=ct-osaka&${stay}`)
    expect(await screen.findByText('No reviews yet.')).toBeTruthy()
    cleanup()

    ratings.mockRejectedValueOnce(new HttpError(503, {}))
    renderAt(`/room-search/providers/prv-tenma?city=ct-osaka&${stay}`)
    expect(await screen.findByText("The ratings didn't load.")).toBeTruthy()
    // The rooms don't wait for them.
    expect(screen.getByText('3 of 4 rooms free for these dates')).toBeTruthy()
    expect(screen.queryByText('No reviews yet.')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('No reviews yet.')).toBeTruthy()
  })

  it('says when the provider is no longer listed', async () => {
    vi.spyOn(catalogueService, 'providerRooms').mockRejectedValue(new HttpError(404, {}))
    renderAt(`/room-search/providers/prv-gone?city=ct-osaka&${stay}`)
    expect(await screen.findByText("This provider isn't listed any more")).toBeTruthy()
  })
})

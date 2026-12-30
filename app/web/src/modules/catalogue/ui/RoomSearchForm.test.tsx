import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSessionStore } from '@/shared/stores/sessionStore'
import {
  Failure,
  find,
  OFFLINE,
  press,
  renderScreen,
  signIn,
  stubServer,
  type,
} from '@/test/screen'
import { market } from '@/test/catalogue'
import type { SearchResult } from '../services/catalogueService'
import { ProviderRoomsScreen } from './ProviderRoomsScreen'
import { RoomSearchScreen } from './RoomSearchScreen'
import { addDays, isoDay } from './searchRules'

const SEARCH = 'GET /search/rooms'
const checkIn = addDays(isoDay(new Date()), 7)
const checkOut = addDays(checkIn, 3)
const base = `/room-search?city=ct-osaka&in=${checkIn}&out=${checkOut}&adults=2&children=0&rooms=1`

const tenma: SearchResult = {
  providerId: 'prv-tenma',
  providerName: 'Tenma House',
  category: 'HOMESTAY',
  logoUrl: null,
  city: 'Osaka',
  countryCode: 'JP',
  roomTypes: ['DOUBLE_BED'],
  amenities: ['FREE_WIFI'],
  roomsFree: 5,
  fromPrice: 9800,
  currency: 'JPY',
}

function open(path = base) {
  const server = stubServer({
    'GET /catalogue/JP/markets': [market('ct-osaka', 'Osaka')],
    'GET /catalogue/KR/markets': [],
    [SEARCH]: { items: [tenma], nextCursor: null, partial: false },
    'GET /search/providers/prv-tenma': {
      providerId: 'prv-tenma',
      providerName: 'Tenma House',
      category: 'HOMESTAY',
      logoUrl: null,
      city: 'Osaka',
      countryCode: 'JP',
      rooms: [],
    },
    'GET /search/ratings': [{ providerId: 'prv-tenma', overallRatingCount: 0 }],
  })
  const { router } = renderScreen(
    [
      { path: '/', element: <p>start</p> },
      { path: '/room-search', element: <RoomSearchScreen /> },
      { path: '/room-search/providers/:providerId', element: <ProviderRoomsScreen /> },
    ],
    path,
  )
  const address = () => Object.fromEntries(new URLSearchParams(router.state.location.search))
  return { server, router, address }
}

let scrollTo: ReturnType<typeof vi.fn>
beforeEach(() => {
  signIn()
  sessionStorage.clear()
  // Newer browsers return a promise here.
  scrollTo = vi.fn(() => Promise.resolve())
  vi.stubGlobal('scrollTo', scrollTo)
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  sessionStorage.clear()
  useSessionStore.getState().signOut()
})

describe('W-12 after pressing Search', () => {
  const intoView = vi.fn()
  const resultsAt = (top: number) =>
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ top } as DOMRect)
  beforeEach(() => {
    intoView.mockClear()
    Element.prototype.scrollIntoView = intoView
  })

  it('brings the results into view and moves the focus to them', async () => {
    open('/room-search')
    await find(/^City/, 'osaka', /^Osaka/)
    intoView.mockClear() // the city list scrolls to its options, too
    resultsAt(window.innerHeight - 50)
    press('Search rooms')
    const card = await screen.findByRole('link', { name: 'Tenma House' })
    await waitFor(() => expect(intoView).toHaveBeenCalledTimes(1))
    expect(document.activeElement?.contains(card)).toBe(true)
    expect(document.activeElement).not.toBe(document.body)
  })

  it('doesn’t move the page when the results already show, or when the search came from a link', async () => {
    open('/room-search')
    await find(/^City/, 'osaka', /^Osaka/)
    intoView.mockClear() // the city list scrolls to its options, too
    resultsAt(200)
    press('Search rooms')
    await screen.findByRole('link', { name: 'Tenma House' })
    await waitFor(() => expect(document.activeElement).not.toBe(document.body))
    expect(intoView).not.toHaveBeenCalled()
    cleanup()

    resultsAt(window.innerHeight - 50)
    open()
    await screen.findByRole('link', { name: 'Tenma House' })
    expect(intoView).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(document.body)
  })
})

describe('W-12 search form', () => {
  it('searches for exactly what was filled in, and keeps it in the address', async () => {
    const { server, address } = open('/room-search')
    const city = (await screen.findByLabelText(/^City/)) as HTMLInputElement
    await waitFor(() => expect(city.disabled).toBe(false))
    type(/^Search/, ' garden ')
    await find(/^City/, 'osaka', /^Osaka/)
    type(/^Check-out/, checkOut)
    type(/^Check-in/, checkIn)
    type(/^Adults/, '3')
    type(/^Children/, '1')
    type(/^Rooms/, '2')
    fireEvent.click(screen.getByLabelText('Hotel'))
    fireEvent.click(screen.getByLabelText('Bunk beds'))
    fireEvent.click(screen.getByLabelText('Kitchen'))
    // Nothing is sent while the form is being filled in.
    expect(server.calls(SEARCH)).toHaveLength(0)
    press('Search rooms')

    await waitFor(() => expect(server.calls(SEARCH)).toHaveLength(1))
    expect(address()).toEqual({
      q: 'garden',
      city: 'ct-osaka',
      in: checkIn,
      out: checkOut,
      adults: '3',
      children: '1',
      rooms: '2',
      category: 'HOTEL',
      type: 'BUNK_BED',
      amenity: 'KITCHEN',
    })
    const sent = Object.values(server.calls(SEARCH)[0].query)
    for (const value of [
      'garden',
      checkIn,
      checkOut,
      '3',
      '1',
      '2',
      'HOTEL',
      'BUNK_BED',
      'KITCHEN',
    ])
      expect(sent).toContain(value)
  })

  it('clears the filters and nothing else', async () => {
    const { address } = open(`${base}&q=garden&category=HOTEL&amenity=KITCHEN`)
    await screen.findByText('Tenma House')
    expect(screen.getByRole('button', { name: /filters \(2\)/ })).toBeTruthy()
    press('Clear filters')
    expect((screen.getByLabelText('Hotel') as HTMLInputElement).checked).toBe(false)
    expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull()
    press('Search rooms')
    await waitFor(() => expect(address().category).toBeUndefined())
    expect(address()).toMatchObject({ q: 'garden', city: 'ct-osaka', adults: '2' })
    expect(address().amenity).toBeUndefined()
  })

  it('sends nothing with a wrong field, puts the cursor on it, and lets go once it is fixed', async () => {
    const { server } = open()
    await screen.findByText('Tenma House')
    type(/^Rooms/, '0')
    press('Search rooms')
    const rooms = screen.getByLabelText(/^Rooms/)
    await waitFor(() => expect(document.activeElement).toBe(rooms))
    expect(rooms.getAttribute('aria-invalid')).toBe('true')
    expect(server.calls(SEARCH)).toHaveLength(1)
    type(/^Rooms/, '1')
    expect(rooms.getAttribute('aria-invalid')).not.toBe('true')
  })

  it('fills the form again from the address on Back', async () => {
    const { router } = open()
    await screen.findByText('Tenma House')
    type(/^Adults/, '4')
    press('Search rooms')
    await waitFor(() => expect(router.state.location.search).toContain('adults=4'))
    void router.navigate(-1)
    await waitFor(() =>
      expect((screen.getByLabelText(/^Adults/) as HTMLInputElement).value).toBe('2'),
    )
    expect(router.state.location.search).toContain('adults=2')
  })
})

describe('W-12 results', () => {
  it('stops loading on scroll after a next page fails, until Try again', async () => {
    // Reports the end of the list as always in view.
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        private callback: IntersectionObserverCallback
        constructor(callback: IntersectionObserverCallback) {
          this.callback = callback
        }
        observe() {
          queueMicrotask(() =>
            this.callback(
              [{ isIntersecting: true } as IntersectionObserverEntry],
              this as unknown as IntersectionObserver,
            ),
          )
        }
        disconnect() {}
      },
    )
    let nextPage: unknown = OFFLINE
    const { server, router } = open('/')
    server.answer(SEARCH, ({ query }: { query: Record<string, string> }) =>
      query.cursor ? nextPage : { items: [tenma], nextCursor: 'c2', partial: false },
    )
    const nextCalls = () => server.calls(SEARCH).filter((call) => call.query.cursor).length
    void router.navigate(base)

    expect(await screen.findByText("More providers didn't load.")).toBeTruthy()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(nextCalls()).toBe(1)

    nextPage = {
      items: [{ ...tenma, providerId: 'prv-2', providerName: 'Kansai Stays' }],
      nextCursor: null,
      partial: false,
    }
    press('Try again')
    expect(await screen.findByText('Kansai Stays')).toBeTruthy()
    expect(nextCalls()).toBe(2)
  })

  it('keeps the button while the next page loads, and doesn’t call that trying again', async () => {
    let next: (page: object) => void = () => undefined
    const { server, router } = open('/')
    server.answer(SEARCH, ({ query }: { query: Record<string, string> }) =>
      query.cursor
        ? new Promise((resolve) => (next = resolve))
        : { items: [tenma], nextCursor: 'c2', partial: true },
    )
    void router.navigate(base)
    const more = await screen.findByRole('button', { name: 'Show more providers' })
    fireEvent.click(more)
    await waitFor(() => expect(more.getAttribute('aria-busy')).toBe('true'))
    expect(more.isConnected).toBe(true)
    expect(screen.getByText(/some providers may be missing/)).toBeTruthy()
    await waitFor(() => expect(server.calls(SEARCH)).toHaveLength(2))
    next({
      items: [{ ...tenma, providerId: 'prv-2', providerName: 'Kansai Stays' }],
      nextCursor: null,
      partial: false,
    })
    expect(await screen.findByText('Kansai Stays')).toBeTruthy()
  })

  it('keeps the results when they can’t be refreshed, and says so', async () => {
    const { server, router } = open('/')
    server.answer(SEARCH, { items: [tenma], nextCursor: null, partial: true })
    void router.navigate(base)
    await screen.findByText(/some providers may be missing/)
    server.answer(SEARCH, new Failure(503))
    press('Try again')
    expect(await screen.findByText(/didn't refresh/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Tenma House' })).toBeTruthy()

    server.answer(SEARCH, { items: [tenma], nextCursor: null, partial: false })
    press('Try again')
    await waitFor(() => expect(screen.queryByText(/didn't refresh/)).toBeNull())
    expect(screen.queryByText(/some providers may be missing/)).toBeNull()
  })

  it('opens a provider at the top, and Back returns to the same place in the list', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { router } = open('/')
    void router.navigate(base)
    await screen.findByText('Tenma House')
    vi.stubGlobal('scrollY', 640)
    fireEvent.scroll(window)

    fireEvent.click(screen.getByRole('link', { name: 'Tenma House' }))
    expect(await screen.findByRole('heading', { name: 'Tenma House' })).toBeTruthy()
    expect(scrollTo).toHaveBeenLastCalledWith(0, 0)

    scrollTo.mockClear()
    void router.navigate(-1)
    await screen.findByText(/1 provider/)
    await waitFor(() => expect(scrollTo).toHaveBeenCalledWith(0, 640))
    // React complains when an effect hands back the promise from scrollTo.
    expect(errors).not.toHaveBeenCalled()
  })

  it('starts at the top on a first page load, whatever another visit left behind', async () => {
    sessionStorage.setItem('room-search-scroll:default', '640')
    open()
    await screen.findByText('Tenma House')
    expect(scrollTo).not.toHaveBeenCalled()
  })
})

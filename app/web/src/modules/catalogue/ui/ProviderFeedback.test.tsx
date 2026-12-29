import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { Failure, press, renderScreen, signIn, stubServer } from '@/test/screen'
import { ProviderRoomsScreen } from './ProviderRoomsScreen'
import { addDays, isoDay } from './searchRules'

// The answers here are what the real services sent (28 Dec 2026): empty fields are left out.
const RATINGS = 'GET /search/ratings'
const COMMENTS = 'GET /search/providers/p-1/comments'
const checkIn = addDays(isoDay(new Date()), 7)
const stay = `city=JP-KYO&in=${checkIn}&out=${addDays(checkIn, 2)}&adults=2&children=0&rooms=1`

function open(answers: Record<string, unknown> = {}) {
  const server = stubServer({
    'GET /search/providers/p-1': {
      providerId: 'p-1',
      providerName: 'Sakura Stay',
      category: 'HOTEL',
      logoUrl: null,
      city: 'Kyoto',
      countryCode: 'JP',
      rooms: [],
    },
    [RATINGS]: [
      {
        providerId: 'p-1',
        overallRating: 4.4,
        overallRatingCount: 128,
        subcategories: [{ category: 'SERVICE', averageScore: 4.5 }, { category: 'ROOM' }],
      },
    ],
    [COMMENTS]: { status: 'OK', items: [] },
    ...answers,
  })
  renderScreen([{ path: '/p/:providerId', element: <ProviderRoomsScreen /> }], `/p/p-1?${stay}`)
  return server
}

beforeEach(() => {
  signIn('p-1')
  vi.stubGlobal('scrollTo', vi.fn())
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  useSessionStore.getState().signOut()
})

describe('W-13 ratings and comments, each from its own call', () => {
  it('shows the scores there are, and says which nobody has given yet', async () => {
    const server = open()
    expect(await screen.findByText('4.4')).toBeTruthy()
    expect(screen.getByText('out of 5, from 128 reviews')).toBeTruthy()
    expect(screen.getByText('4.5')).toBeTruthy()
    expect(screen.getAllByText('None yet')).toHaveLength(2)
    expect(await screen.findByText('No comments shared yet.')).toBeTruthy()
    expect(server.calls(RATINGS)[0].query).toEqual({ providerIds: 'p-1' })
    expect(server.calls(COMMENTS)[0].query).toEqual({})
  })

  it('keeps the rooms when neither can be read, and asks for each again on its own', async () => {
    const server = open({ [RATINGS]: new Failure(503), [COMMENTS]: new Failure(503) })
    expect(await screen.findByText("The ratings didn't load.")).toBeTruthy()
    expect(await screen.findByText("The comments didn't load.")).toBeTruthy()
    expect(screen.getByText('No rooms free for these dates')).toBeTruthy()

    server.answer(COMMENTS, {
      status: 'OK',
      items: [{ comment: 'Quiet.', createdAt: '2026-12-01T03:00:00Z' }],
    })
    fireEvent.click(screen.getAllByRole('button', { name: 'Try again' })[1])
    expect(await screen.findByText('Quiet.')).toBeTruthy()
    expect(screen.getByText("The ratings didn't load.")).toBeTruthy()
    expect(server.calls(RATINGS)).toHaveLength(1)
  })

  it('leaves out reviews without words and loads more, also after a failed try', async () => {
    let next: unknown = new Failure(503)
    const server = open({
      [COMMENTS]: ({ query }: { query: Record<string, string> }) =>
        query.cursor
          ? next
          : { status: 'OK', items: [{ createdAt: '2026-12-01T03:00:00Z' }], nextCursor: 'c2' },
    })
    expect(await screen.findByText('The reviews so far have only stars.')).toBeTruthy()
    press('Show more comments')
    expect(await screen.findByText("More comments didn't load.")).toBeTruthy()

    next = {
      status: 'OK',
      items: [{ comment: 'Lovely garden.', createdAt: '2026-12-02T03:00:00Z' }],
    }
    press('Try again')
    expect(await screen.findByText('Lovely garden.')).toBeTruthy()
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Show more comments' })).toBeNull(),
    )
    expect(server.calls(COMMENTS).map((call) => call.query.cursor)).toEqual([undefined, 'c2', 'c2'])
  })
})

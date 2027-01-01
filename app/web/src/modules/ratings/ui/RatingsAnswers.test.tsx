import { cleanup, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { Failure, renderScreen, signIn, stubServer } from '@/test/screen'
import { RatingsScreen } from './RatingsScreen'

const RATINGS = 'GET /search/ratings'
const COMMENTS = 'GET /search/providers/p-1/comments'
const mine = { providerId: 'p-1', overallRating: 4, overallRatingCount: 1, subcategories: [] }

function open(answers: Record<string, unknown>) {
  const server = stubServer({ [COMMENTS]: { items: [], nextCursor: null }, ...answers })
  renderScreen([{ path: '/', element: <RatingsScreen /> }], '/')
  return server
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  useSessionStore.getState().signOut()
})

describe('W-08 answers that are easy to misread', () => {
  it('never shows another provider’s scores as one’s own', async () => {
    signIn()
    open({ [RATINGS]: [{ ...mine, providerId: 'p-2', overallRating: 1.2 }] })
    expect(await screen.findByText('Ratings are temporarily unavailable.')).toBeTruthy()
    expect(screen.queryByText('1.2 / 5')).toBeNull()
    expect(screen.queryByText('No ratings yet.')).toBeNull()
  })

  it('shows "No ratings" for a part nobody rated, next to the scores there are', async () => {
    signIn()
    open({
      [RATINGS]: [
        {
          ...mine,
          subcategories: [
            { category: 'SERVICE', averageScore: null, ratingCount: 0, presetOptions: [] },
            { category: 'ROOM', averageScore: 3, ratingCount: 1, presetOptions: null },
          ],
        },
      ],
    })
    expect(await screen.findByText('4.0 / 5')).toBeTruthy()
    expect(screen.getAllByText('1 rating')).toHaveLength(2)
    expect(screen.getByText('No ratings')).toBeTruthy()
    expect(screen.getByText('3.0 / 5')).toBeTruthy()
  })

  it('keeps the scores when only the comments can’t be loaded', async () => {
    signIn()
    open({ [RATINGS]: [mine], [COMMENTS]: new Failure(503) })
    expect(await screen.findByText('4.0 / 5')).toBeTruthy()
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy()
    expect(screen.getByText('4.0 / 5')).toBeTruthy()
  })
})

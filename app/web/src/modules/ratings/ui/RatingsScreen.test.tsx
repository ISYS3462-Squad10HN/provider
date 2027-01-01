import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { RatingsScreen } from './RatingsScreen'

const provider = { id: 'own-provider', email: 'owner@example.test', companyName: 'Example' }
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

afterEach(() => {
  cleanup()
  useSessionStore.getState().signOut()
  vi.unstubAllGlobals()
})

function renderRatings() {
  useSessionStore.getState().signIn('demo-token', provider)
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RatingsScreen />
    </QueryClientProvider>,
  )
}

it('loads the signed-in provider’s aggregate and comments and displays the reported percentages', async () => {
  const fetch = vi.fn(async (url: string) => {
    if (url.includes('/comments')) {
      return url.includes('cursor=next')
        ? json({
            items: [{ comment: 'Second comment', createdAt: '2026-12-20' }],
            nextCursor: null,
          })
        : json({
            items: [{ comment: 'First comment', createdAt: '2026-12-21' }],
            nextCursor: 'next',
          })
    }
    return json([
      {
        providerId: provider.id,
        overallRating: 4.7,
        overallRatingCount: 42,
        subcategories: [
          {
            category: 'SERVICE',
            averageScore: 4.8,
            ratingCount: 40,
            presetOptions: [
              {
                starGroup: '4_5_STARS',
                optionCode: 'FOOD',
                label: 'Delicious food',
                selectionCount: 21,
                percentage: 60.5,
              },
            ],
          },
        ],
      },
    ])
  })
  vi.stubGlobal('fetch', fetch)
  renderRatings()

  expect(await screen.findByText('4.7 / 5')).toBeTruthy()
  expect(screen.getByText('42 ratings')).toBeTruthy()
  expect(screen.getByText('40 ratings')).toBeTruthy()
  expect(screen.getByText(/21 selected · 60.5%/)).toBeTruthy()
  expect(await screen.findByText('First comment')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Show more comments' }))
  expect(await screen.findByText('Second comment')).toBeTruthy()
  expect(fetch.mock.calls.map(([url]) => url).filter((url) => url.includes('/comments'))).toEqual([
    '/api/search/providers/own-provider/comments',
    '/api/search/providers/own-provider/comments?cursor=next',
  ])
  fireEvent.click(screen.getByRole('button', { name: 'Refresh ratings' }))
  await waitFor(() =>
    expect(
      fetch.mock.calls.filter(([url]) => url === '/api/search/ratings?providerIds=own-provider'),
    ).toHaveLength(2),
  )
  await waitFor(() =>
    expect(
      fetch.mock.calls.filter(([url]) => url === '/api/search/providers/own-provider/comments'),
    ).toHaveLength(2),
  )
})

it('distinguishes unavailable ratings from zero reviews and can request them again', async () => {
  let attempts = 0
  const fetch = vi.fn(async (url: string) => {
    if (url.includes('/comments'))
      return json({
        items: [{ comment: 'Comments still load', createdAt: '2026-12-21' }],
        nextCursor: null,
      })
    if (++attempts === 1) return json({ message: 'Unavailable' }, 503)
    return json([{ providerId: provider.id, overallRatingCount: 0, subcategories: [] }])
  })
  vi.stubGlobal('fetch', fetch)
  renderRatings()

  expect(await screen.findByText('Ratings are temporarily unavailable.')).toBeTruthy()
  expect(await screen.findByText('Comments still load')).toBeTruthy()
  expect(screen.queryByText('No ratings yet.')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('No ratings yet.')).toBeTruthy()
})

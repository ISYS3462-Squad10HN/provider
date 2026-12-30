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

function mountRatings(client = new QueryClient()) {
  useSessionStore.getState().signIn('demo-token', provider)
  return render(
    <QueryClientProvider client={client}>
      <RatingsScreen />
    </QueryClientProvider>,
  )
}

function renderRatings() {
  mountRatings()
  fireEvent.click(screen.getByRole('button', { name: 'Request ratings' }))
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
  expect(screen.getByRole('heading', { name: '4–5 stars' })).toBeTruthy()
  expect(screen.getByText('60.5% of guests who gave 4–5 stars (21 selected)')).toBeTruthy()
  expect(await screen.findByText('First comment')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Show more comments' }))
  expect(await screen.findByText('Second comment')).toBeTruthy()
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    '/api/search/ratings?providerIds=own-provider',
    '/api/search/providers/own-provider/comments',
    '/api/search/providers/own-provider/comments?cursor=next',
  ])
})

it('distinguishes unavailable ratings from zero reviews and can request them again', async () => {
  const fetch = vi
    .fn()
    .mockImplementationOnce(async () => json({ message: 'Unavailable' }, 503))
    .mockImplementationOnce(async () =>
      json([
        {
          providerId: provider.id,
          overallRatingCount: 0,
          subcategories: [],
        },
      ]),
    )
    .mockImplementationOnce(async () => json({ items: [], nextCursor: null }))
  vi.stubGlobal('fetch', fetch)
  renderRatings()

  expect(await screen.findByText('Ratings are temporarily unavailable.')).toBeTruthy()
  expect(screen.queryByText('No ratings yet')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('No ratings yet')).toBeTruthy()
})

it('keeps the current scores and comments visible during a refresh', async () => {
  let finishRefresh: (value: Response) => void = () => undefined
  const stats = (score: number) =>
    json([{ providerId: provider.id, overallRating: score, overallRatingCount: 1 }])
  const fetch = vi
    .fn()
    .mockImplementationOnce(async () => stats(4.1))
    .mockImplementationOnce(async () =>
      json({ items: [{ comment: 'Our first review', createdAt: '2026-12-21' }] }),
    )
    .mockImplementationOnce(() => new Promise((resolve) => (finishRefresh = resolve)))
  vi.stubGlobal('fetch', fetch)
  renderRatings()

  expect(await screen.findByText('4.1 / 5')).toBeTruthy()
  const comment = await screen.findByText('Our first review')
  const refresh = screen.getByRole('button', { name: 'Refresh ratings' })
  refresh.focus()
  fireEvent.click(refresh)
  expect(screen.getByText('4.1 / 5')).toBeTruthy()
  expect(screen.getByText('Our first review')).toBe(comment)
  expect(document.activeElement).toBe(refresh)
  finishRefresh(stats(4.8))
  expect(await screen.findByText('4.8 / 5')).toBeTruthy()
  expect(screen.queryByText('4.1 / 5')).toBeNull()
  expect(fetch).toHaveBeenCalledTimes(3)
})

it('keeps focus when the user retries a failed request after returning to Ratings', async () => {
  let finishRetry: (value: Response) => void = () => undefined
  const unavailable = () => json({ message: 'Unavailable' }, 503)
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(unavailable())
      .mockImplementationOnce(() => new Promise((resolve) => (finishRetry = resolve))),
  )
  const client = new QueryClient()
  const first = mountRatings(client)
  fireEvent.click(screen.getByRole('button', { name: 'Request ratings' }))
  await screen.findByRole('button', { name: 'Try again' })
  first.unmount()

  mountRatings(client)
  const retry = screen.getByRole('button', { name: 'Try again' })
  retry.focus()
  fireEvent.click(retry)
  await waitFor(() => expect(retry.getAttribute('aria-busy')).toBe('true'))
  expect(document.activeElement).toBe(retry)
  finishRetry(unavailable())
  await waitFor(() => expect(retry.hasAttribute('aria-busy')).toBe(false))
  expect(document.activeElement).toBe(retry)
})

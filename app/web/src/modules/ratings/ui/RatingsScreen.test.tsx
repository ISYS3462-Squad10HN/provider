import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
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
  expect(screen.queryByText('No ratings yet')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText(/No ratings yet/)).toBeTruthy()
  expect(screen.getByText('Ratings appear after guests stay and rate you.')).toBeTruthy()
  expect(screen.getByText('Ratings appear after guests stay and rate you.')).toBeTruthy()
})

it('keeps the current scores and comments visible during a refresh', async () => {
  let finishRefresh: (value: Response) => void = () => undefined
  const stats = (score: number) =>
    json([{ providerId: provider.id, overallRating: score, overallRatingCount: 1 }])
  let requests = 0
  const fetch = vi.fn(async (url: string) => {
    if (url.includes('/comments'))
      return json({ items: [{ comment: 'Our first review', createdAt: '2026-12-21' }] })
    if (++requests === 1) return stats(4.1)
    return new Promise<Response>((resolve) => (finishRefresh = resolve))
  })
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
  expect(fetch.mock.calls.filter(([url]) => !url.includes('/comments'))).toHaveLength(2)
})

it('preserves the last ratings, timestamp and comments when a refresh fails', async () => {
  let requests = 0
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.includes('/comments'))
        return json({ items: [{ comment: 'A previous guest comment', createdAt: '2026-12-21' }] })
      if (++requests > 1) return json({ message: 'Unavailable' }, 503)
      return json([{ providerId: provider.id, overallRating: 4.1, overallRatingCount: 1 }])
    }),
  )
  mountRatings()
  expect(await screen.findByText('4.1 / 5')).toBeTruthy()
  expect(await screen.findByText('A previous guest comment')).toBeTruthy()
  const timestamp = screen
    .getByText(/Updated/)
    .querySelector('time')
    ?.getAttribute('datetime')
  const refresh = screen.getByRole('button', { name: 'Refresh ratings' })
  refresh.focus()
  fireEvent.click(refresh)
  expect(
    await screen.findByText('Could not refresh ratings. Showing the last successful result.'),
  ).toBeTruthy()
  expect(screen.getByText('4.1 / 5')).toBeTruthy()
  expect(screen.getByText('A previous guest comment')).toBeTruthy()
  expect(document.activeElement).toBe(refresh)
  expect(
    screen
      .getByText(/Updated/)
      .querySelector('time')
      ?.getAttribute('datetime'),
  ).toBe(timestamp)
})

it('tries again on return to Ratings and retains focus when a manual retry fails', async () => {
  let finishRetry: (value: Response) => void = () => undefined
  const unavailable = () => json({ message: 'Unavailable' }, 503)
  let requests = 0
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.includes('/comments')) return json({ items: [] })
      if (++requests <= 2) return unavailable()
      return new Promise<Response>((resolve) => (finishRetry = resolve))
    }),
  )
  const client = new QueryClient()
  const first = mountRatings(client)
  await screen.findByRole('button', { name: 'Try again' })
  first.unmount()

  mountRatings(client)
  const retry = await screen.findByRole('button', { name: 'Try again' })
  expect(requests).toBe(2)
  retry.focus()
  fireEvent.click(retry)
  await waitFor(() => expect(retry.getAttribute('aria-busy')).toBe('true'))
  expect(document.activeElement).toBe(retry)
  finishRetry(unavailable())
  await waitFor(() => expect(retry.hasAttribute('aria-busy')).toBe(false))
  expect(document.activeElement).toBe(retry)
})

it('shows an error instead of pausing an offline stats request', async () => {
  onlineManager.setOnline(false)
  try {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Offline')))
    mountRatings()
    expect(await screen.findByText('Ratings are temporarily unavailable.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
  } finally {
    onlineManager.setOnline(true)
  }
})

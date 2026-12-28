import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { installMockApi } from '@/dev/mockApi'
import { urls } from '@/shared/config/urls'
import type { RatingStatisticsReply } from '../services/ratingStatistics'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { RatingsScreen } from './RatingsScreen'

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  sessionStorage.clear()
  useSessionStore.getState().signOut()
})

function demoProvider(id = 'own-provider') {
  vi.stubEnv('DEV', true)
  vi.stubEnv('VITE_MOCK_API', 'true')
  vi.stubEnv('VITE_LIVE_API', '')
  useSessionStore.getState().signIn('local-test-token', {
    id,
    companyName: 'Sample Stay',
    email: 'desk@example.test',
  })
}

function renderRatings(client = new QueryClient()) {
  render(
    <QueryClientProvider client={client}>
      <RatingsScreen />
    </QueryClientProvider>,
  )
}

function requestRatings(load: (providerId: string) => Promise<RatingStatisticsReply>) {
  demoProvider()
  const fetch = vi.fn(async () => Response.json(await load('own-provider')))
  vi.stubGlobal('fetch', fetch)
  renderRatings()
  fireEvent.click(screen.getByRole('button', { name: 'Request ratings' }))
  return fetch
}

it('shows only its own aggregate and uses the percentage already calculated by Customer', async () => {
  const load = vi.fn(async (): Promise<RatingStatisticsReply> => ({
    status: 'SUCCESS',
    providers: [
      { providerId: 'other', overallRating: 1.3, overallRatingCount: 2, subcategories: [] },
      {
        providerId: 'own-provider',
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
                percentage: 60,
              },
            ],
          },
        ],
      },
    ],
  }))
  const fetch = requestRatings(load)

  expect(await screen.findByText('4.7 / 5')).toBeTruthy()
  expect(screen.getByText('42 ratings')).toBeTruthy()
  expect(screen.getByText('60% of guests who gave 4–5 stars (21 selected)')).toBeTruthy()
  expect(screen.queryByText('1.3 / 5')).toBeNull()
  expect(fetch).toHaveBeenCalledWith(
    `/api${urls.ratings.sampleStatistics}`,
    expect.objectContaining({ method: 'GET' }),
  )
})

it('distinguishes a failed request from zero reviews and allows a later successful request', async () => {
  const load = vi
    .fn<() => Promise<RatingStatisticsReply>>()
    .mockResolvedValueOnce({
      status: 'FAILURE',
      providers: [],
      error: { errorCode: 'ERR_RATING_SHARD_UNAVAILABLE' },
    })
    .mockResolvedValueOnce({
      status: 'SUCCESS',
      providers: [
        {
          providerId: 'own-provider',
          overallRating: null,
          overallRatingCount: 0,
          subcategories: [],
        },
      ],
    })
  requestRatings(load)

  const error = await screen.findByRole('alert')
  expect(within(error).getByText('Ratings are temporarily unavailable.')).toBeTruthy()
  expect(screen.queryByText('No ratings yet.')).toBeNull()
  fireEvent.click(within(error).getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('No ratings yet.')).toBeTruthy()
  expect(load).toHaveBeenCalledTimes(2)
})

it('drops the previous result when a refresh has no statistics for the signed-in provider', async () => {
  const load = vi
    .fn<() => Promise<RatingStatisticsReply>>()
    .mockResolvedValueOnce({
      status: 'SUCCESS',
      providers: [
        {
          providerId: 'own-provider',
          overallRating: 4.7,
          overallRatingCount: 42,
          subcategories: [],
        },
      ],
    })
    .mockResolvedValueOnce({
      status: 'SUCCESS',
      providers: [
        {
          providerId: 'other-provider',
          overallRating: 1.3,
          overallRatingCount: 2,
          subcategories: [],
        },
      ],
    })
  requestRatings(load)

  expect(await screen.findByText('4.7 / 5')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Refresh ratings' }))
  expect(await screen.findByText('Ratings are temporarily unavailable.')).toBeTruthy()
  expect(screen.queryByText('4.7 / 5')).toBeNull()
  expect(screen.queryByText('1.3 / 5')).toBeNull()
  expect(screen.queryByText('No ratings yet.')).toBeNull()
})

it('never offers demo ratings while the app uses a live Account service', () => {
  vi.stubEnv('DEV', true)
  vi.stubEnv('VITE_MOCK_API', 'true')
  vi.stubEnv('VITE_LIVE_API', '/auth,/providers')
  useSessionStore.getState().signIn('local-test-token', {
    id: 'own-provider',
    companyName: 'Sample Stay',
    email: 'desk@example.test',
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RatingsScreen />
    </QueryClientProvider>,
  )
  expect(screen.getByText('Ratings aren’t available yet.')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Request ratings' })).toBeNull()
})

it('groups the sample options by stars and reuses the provider’s fetched data on return', async () => {
  demoProvider('prov-sakura')
  sessionStorage.setItem('mock-api-signed-in', '1')
  sessionStorage.setItem('mock-latency', '1')
  vi.stubGlobal('fetch', vi.fn())
  installMockApi()
  const fetch = vi.spyOn(window, 'fetch')
  const client = new QueryClient()
  renderRatings(client)
  fireEvent.click(screen.getByRole('button', { name: 'Request ratings' }))
  await screen.findByText('4.7 / 5')
  expect(
    screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent),
  ).toEqual(['1–2 stars', '3 stars', '4–5 stars'])
  cleanup()

  renderRatings(client)
  expect(await screen.findByText('4.7 / 5')).toBeTruthy()
  expect(fetch).toHaveBeenCalledTimes(1)
  fetch.mockRestore()
})

it('keeps the retry button focused and ignores a second press while the sample is loading', async () => {
  demoProvider('prov-sakura')
  sessionStorage.setItem('mock-api-signed-in', '1')
  sessionStorage.setItem('mock-down', urls.ratings.sampleStatistics)
  sessionStorage.setItem('mock-latency', '30')
  vi.stubGlobal('fetch', vi.fn())
  installMockApi()
  const fetch = vi.spyOn(window, 'fetch')
  renderRatings()
  fireEvent.click(screen.getByRole('button', { name: 'Request ratings' }))
  const retry = await screen.findByRole('button', { name: 'Try again' })
  retry.focus()
  fireEvent.click(retry)
  expect(retry.getAttribute('aria-busy')).toBe('true')
  fireEvent.click(retry)
  await screen.findByText('Requesting ratings…')
  await screen.findByRole('alert')
  await within(await screen.findByRole('alert')).findByRole('button', { name: 'Try again' })
  await waitFor(() => expect(retry.hasAttribute('aria-busy')).toBe(false))
  expect(document.activeElement).toBe(retry)
  expect(fetch).toHaveBeenCalledTimes(2)
  fetch.mockRestore()
})

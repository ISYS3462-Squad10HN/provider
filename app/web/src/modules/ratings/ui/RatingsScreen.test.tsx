import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { RatingStatisticsReply } from '../services/ratingStatistics'
import { RatingsRequest } from './RatingsScreen'

afterEach(cleanup)

function renderRatings(load: (providerId: string) => Promise<RatingStatisticsReply>) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RatingsRequest providerId="own-provider" load={load} />
    </QueryClientProvider>,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Request ratings' }))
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
  renderRatings(load)

  expect(await screen.findByText('4.7 / 5')).toBeTruthy()
  expect(screen.getByText('42 ratings')).toBeTruthy()
  expect(screen.getByText(/21 selected · 60%/)).toBeTruthy()
  expect(screen.queryByText('1.3 / 5')).toBeNull()
  expect(load).toHaveBeenCalledWith('own-provider')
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
  renderRatings(load)

  const error = await screen.findByRole('alert')
  expect(within(error).getByText('Ratings are temporarily unavailable.')).toBeTruthy()
  expect(screen.queryByText('No ratings yet.')).toBeNull()
  fireEvent.click(within(error).getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('No ratings yet.')).toBeTruthy()
  expect(load).toHaveBeenCalledTimes(2)
})

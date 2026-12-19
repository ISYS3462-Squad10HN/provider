import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HttpError } from '@/shared/http/httpClient'
import { PagedTable } from './PagedTable'

afterEach(cleanup)

function renderTable(
  loadPage: (cursor: string | null) => Promise<{ items: string[]; nextCursor: null }>,
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <PagedTable
        label="Bookings"
        queryKey={['bookings-down']}
        loadPage={loadPage}
        columns={[{ id: 'guest', header: 'Guest', cell: (row: string) => row }]}
        getRowKey={(row) => row}
      />
    </QueryClientProvider>,
  )
}

describe('PagedTable when the service is down (S-02)', () => {
  it('says the service is back in a moment, and Try again loads the list', async () => {
    const loadPage = vi
      .fn()
      .mockRejectedValueOnce(new HttpError(503, { detail: 'Service temporarily unavailable' }))
      .mockResolvedValueOnce({ items: ['Aiko Tanaka'], nextCursor: null })
    renderTable(loadPage)

    expect(await screen.findByRole('heading', { name: 'Back in a moment' })).toBeTruthy()
    expect(screen.getByText(/Bookings can’t be reached right now/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Aiko Tanaka')).toBeTruthy()
  })

  it('keeps the plain error for other failures', async () => {
    renderTable(() => Promise.reject(new HttpError(500, null)))
    expect(await screen.findByText('Couldn’t load bookings.')).toBeTruthy()
    expect(screen.queryByText('Back in a moment')).toBeNull()
  })
})

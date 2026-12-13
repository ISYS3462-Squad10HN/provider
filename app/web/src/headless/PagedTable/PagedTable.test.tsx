import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PagedTable } from './PagedTable'

// jsdom has no IntersectionObserver: this one reports the end of the list as always in view, the case from the
// PR #94 review (a short list whose "Load more" stays on screen).
class AlwaysVisible {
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
  unobserve() {}
  takeRecords() {
    return []
  }
}

beforeEach(() => vi.stubGlobal('IntersectionObserver', AlwaysVisible))
afterEach(() => vi.unstubAllGlobals())

describe('PagedTable', () => {
  it('stops loading on scroll after a next page fails, and Try again asks once more', async () => {
    let secondCalls = 0
    const loadPage = vi.fn(async (cursor: string | null) => {
      if (cursor === null) return { items: ['Aiko Tanaka'], nextCursor: 'p2' }
      secondCalls += 1
      throw new Error('offline')
    })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <PagedTable
          label="Bookings"
          queryKey={['bookings-test']}
          loadPage={loadPage}
          columns={[{ id: 'guest', header: 'Guest', cell: (row: string) => row }]}
          getRowKey={(row) => row}
        />
      </QueryClientProvider>,
    )

    expect(await screen.findByText('Couldn’t load more bookings.', { exact: false })).toBeTruthy()
    // Give any further observer rounds a chance to fire: there must be none.
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
    expect(secondCalls).toBe(1)
    expect(screen.getByText('Aiko Tanaka')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(secondCalls).toBe(2))
  })
})

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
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
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('PagedTable', () => {
  it('keeps loaded rows and exposes a retry after a refresh fails', async () => {
    const loadPage = vi
      .fn<() => Promise<{ items: string[]; nextCursor: null }>>()
      .mockResolvedValueOnce({ items: ['Aiko Tanaka'], nextCursor: null })
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ items: ['Min Seo'], nextCursor: null })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const queryKey = ['refresh-test']
    render(
      <QueryClientProvider client={client}>
        <PagedTable
          label="Bookings"
          queryKey={queryKey}
          loadPage={loadPage}
          columns={[{ id: 'guest', header: 'Guest', cell: (row: string) => row }]}
          getRowKey={(row) => row}
        />
      </QueryClientProvider>,
    )

    await screen.findByText('Aiko Tanaka')
    await act(() => client.invalidateQueries({ queryKey }))
    expect((await screen.findByRole('alert')).textContent).toContain('Couldn’t refresh bookings.')
    expect(screen.getByText('Aiko Tanaka')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await screen.findByText('Min Seo')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('doesn’t load more on scroll after a refresh fails, until Try again', async () => {
    const seen = { last: (): void => undefined }
    vi.stubGlobal(
      'IntersectionObserver',
      class extends AlwaysVisible {
        observe() {
          seen.last = () => super.observe()
        }
      },
    )
    let offline = false
    const loadPage = vi.fn(async (cursor: string | null) => {
      if (offline) throw new Error('offline')
      return cursor === null
        ? { items: ['Aiko Tanaka'], nextCursor: 'p2' }
        : { items: ['Min Seo'], nextCursor: null }
    })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const queryKey = ['refresh-scroll-test']
    render(
      <QueryClientProvider client={client}>
        <PagedTable
          label="Bookings"
          queryKey={queryKey}
          loadPage={loadPage}
          columns={[{ id: 'guest', header: 'Guest', cell: (row: string) => row }]}
          getRowKey={(row) => row}
        />
      </QueryClientProvider>,
    )
    await screen.findByText('Aiko Tanaka')
    offline = true
    seen.last = () => undefined
    await act(() => client.invalidateQueries({ queryKey }))
    await screen.findByRole('alert')
    offline = false
    seen.last()
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
    expect(loadPage).toHaveBeenCalledTimes(2)
    expect(screen.queryByText('Min Seo')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    seen.last()
    expect(await screen.findByText('Min Seo')).toBeTruthy()
  })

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

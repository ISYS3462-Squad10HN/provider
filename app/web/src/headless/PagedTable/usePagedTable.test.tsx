import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { usePagedTable } from './usePagedTable'

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

const pages: Record<string, { items: number[]; nextCursor: string | null }> = {
  first: { items: [1, 2], nextCursor: 'second' },
  second: { items: [3], nextCursor: null },
}

describe('usePagedTable (headless behaviour, no markup)', () => {
  it('loads the first page, then the next on loadMore, until there is no cursor', async () => {
    const loadPage = vi.fn((cursor: string | null) => Promise.resolve(pages[cursor ?? 'first']))
    const { result } = renderHook(() => usePagedTable({ queryKey: ['test'], loadPage }), {
      wrapper,
    })
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current.rows).toEqual([1, 2])
    expect(result.current.hasMore).toBe(true)

    act(() => result.current.loadMore())
    await waitFor(() => expect(result.current.rows).toEqual([1, 2, 3]))
    expect(result.current.hasMore).toBe(false)
    expect(loadPage).toHaveBeenLastCalledWith('second')
  })

  it('reports an error so the table can offer Try again', async () => {
    const loadPage = vi.fn(() => Promise.reject(new Error('offline')))
    const { result } = renderHook(() => usePagedTable({ queryKey: ['fail'], loadPage }), {
      wrapper,
    })
    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(result.current.rows).toEqual([])
  })
})

import { useInfiniteQuery, type QueryKey } from '@tanstack/react-query'
import { useLoadError } from '@/shared/http/loadError'
import type { Page } from '@/shared/http/httpClient'

export interface UsePagedTableArgs<T> {
  queryKey: QueryKey
  // Supplied by the feature module's hook; PagedTable never calls the backend itself.
  loadPage: (cursor: string | null) => Promise<Page<T>>
}

// Behaviour only: loads pages by cursor, keeps them cached, knows if there is more.
export function usePagedTable<T>({ queryKey, loadPage }: UsePagedTableArgs<T>) {
  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => loadPage(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  })

  return {
    rows: query.data?.pages.flatMap((p) => p.items) ?? [],
    isLoading: query.isPending,
    /** Kept while trying again, so the message and its button stay. */
    error: useLoadError(query),
    hasMore: query.hasNextPage,
    isLoadingMore: query.isFetchingNextPage,
    /** The last next-page request failed: stop loading on scroll until someone asks again. */
    moreFailed: query.isFetchNextPageError,
    refreshFailed: query.isRefetchError,
    isFetching: query.isFetching,
    loadMore: () => {
      if (query.hasNextPage && !query.isFetching) void query.fetchNextPage({ cancelRefetch: false })
    },
    refetch: query.refetch,
  }
}

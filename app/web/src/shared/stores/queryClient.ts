import { QueryClient } from '@tanstack/react-query'
import { HttpError } from '@/shared/http/httpClient'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Retrying a 4xx never helps; retry network and server errors twice.
      retry: (failureCount, error) =>
        !(error instanceof HttpError && error.status < 500) && failureCount < 2,
      refetchOnWindowFocus: false,
    },
  },
})

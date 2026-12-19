import { QueryClient } from '@tanstack/react-query'
import { HttpError } from '@/shared/http/httpClient'
import { useSessionStore } from './sessionStore'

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

// Data belongs to the provider who loaded it. Whenever that provider signs out (the button, or an
// expired session) or another one takes their place, nothing loaded before is kept.
useSessionStore.subscribe((state, previous) => {
  if (previous.provider && state.provider?.id !== previous.provider.id) queryClient.clear()
})

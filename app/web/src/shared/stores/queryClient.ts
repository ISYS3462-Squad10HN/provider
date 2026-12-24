import { QueryClient } from '@tanstack/react-query'
import { isTemporary } from '@/shared/http/temporary'
import { useSessionStore } from './sessionStore'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Retrying the server's answer (most 4xx) never helps; retry errors that may pass (network, 5xx, 429) twice.
      retry: (failureCount, error) => isTemporary(error) && failureCount < 2,
      refetchOnWindowFocus: false,
    },
  },
})

// Data belongs to the provider who loaded it. Whenever that provider signs out (the button, or an
// expired session) or another one takes their place, nothing loaded before is kept.
useSessionStore.subscribe((state, previous) => {
  if (previous.provider && state.provider?.id !== previous.provider.id) queryClient.clear()
})

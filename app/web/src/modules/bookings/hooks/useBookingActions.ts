import { useMutation, useQueryClient } from '@tanstack/react-query'
import { HttpError } from '@/shared/http/httpClient'
import { bookingService } from '../services/bookingService'
import { bookingKeys } from './useBookingList'

export type BookingAction = 'approve' | 'cancel' | 'archive'

const calls: Record<BookingAction, (id: string) => Promise<unknown>> = {
  approve: (id) => bookingService.approve(id),
  cancel: (id) => bookingService.cancel(id),
  archive: (id) => bookingService.archive(id),
}

function actionMessage(error: unknown): string {
  if (error instanceof HttpError) {
    if (error.status === 409)
      return 'This booking was changed by someone else. The list has been refreshed.'
    if (error.status === 404) return 'This booking no longer exists.'
    if (error.status >= 500) return 'The booking service is not responding. Please try again.'
    return error.message
  }
  return 'Could not reach the server. Check your connection and try again.'
}

// Approve / cancel / archive. Any change refreshes every bookings tab, since a booking moves between tabs.
export function useBookingActions() {
  const queryClient = useQueryClient()

  const mutation = useMutation({
    mutationFn: ({ action, id }: { action: BookingAction; id: string }) => calls[action](id),
    onSettled: () => queryClient.invalidateQueries({ queryKey: bookingKeys.all }),
  })

  return async (action: BookingAction, id: string) => {
    try {
      await mutation.mutateAsync({ action, id })
    } catch (e) {
      throw new Error(actionMessage(e))
    }
  }
}

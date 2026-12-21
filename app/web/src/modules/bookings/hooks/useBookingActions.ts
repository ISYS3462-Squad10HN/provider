import { useMutation, useQueryClient } from '@tanstack/react-query'
import { HttpError } from '@/shared/http/httpClient'
import { isTemporary } from '@/shared/http/temporary'
import { bookingService, type Booking } from '../services/bookingService'
import { bookingKeys } from './useBookingList'

export type BookingAction = 'approve' | 'cancel' | 'archive'

const calls: Record<BookingAction, (id: string) => Promise<Booking>> = {
  approve: (id) => bookingService.approve(id),
  cancel: (id) => bookingService.cancel(id),
  archive: (id) => bookingService.archive(id),
}

function actionMessage(error: unknown): string {
  if (error instanceof HttpError) {
    if (error.status === 409)
      return 'This booking was changed by someone else. The list has been refreshed.'
    if (error.status === 404) return 'This booking no longer exists.'
    if (isTemporary(error)) return 'The booking service is not responding. Please try again.'
    return error.message
  }
  return 'Could not reach the server. Check your connection and try again.'
}

// Approve / cancel / archive. Any change refreshes every bookings list and count, since a booking moves
// between tabs; the panel shows the booking as the backend returned it.
export function useBookingActions() {
  const queryClient = useQueryClient()

  const mutation = useMutation({
    mutationFn: ({ action, id }: { action: BookingAction; id: string }) => calls[action](id),
    onSuccess: (booking) => queryClient.setQueryData(bookingKeys.one(booking.id), booking),
    onSettled: () => queryClient.invalidateQueries({ queryKey: bookingKeys.all }),
  })

  return async (action: BookingAction, id: string) => {
    try {
      return await mutation.mutateAsync({ action, id })
    } catch (e) {
      throw new Error(actionMessage(e))
    }
  }
}

import { useNoBookingsYet } from '@/modules/bookings'
import { useFirstRooms } from '@/modules/catalogue'
import { categories, useProfile } from '@/modules/profile'

export interface GettingStartedState {
  /** The chosen category's name; null while none is chosen. */
  category: string | null
  hasLogo: boolean
  /** Where the first rooms go; null until there is a branch. */
  firstBranchId: string | null
}

/**
 * What a new provider still has to do before a booking can arrive. Null when nothing is left, when bookings have
 * already come, and while (or when) something can't be read: a finished step is never asked for again.
 */
export function useGettingStarted(): GettingStartedState | null {
  const profile = useProfile().data
  // Most providers have bookings, so for them the branches and rooms are not asked for at all.
  const noBookingsYet = useNoBookingsYet()
  const { data: rooms } = useFirstRooms(noBookingsYet)

  if (!noBookingsYet || !profile || !rooms) return null
  if (profile.category && rooms.hasRooms) return null
  return {
    category: categories.find((c) => c.value === profile.category)?.label ?? null,
    hasLogo: profile.logoUrl !== null,
    firstBranchId: rooms.branchId,
  }
}

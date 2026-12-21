import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { HttpError } from '@/shared/http/httpClient'
import { isTemporary } from '@/shared/http/temporary'
import { catalogueService, type BranchInput, type CountryCode } from '../services/catalogueService'

// Every key starts with 'branches', so one invalidation also refreshes the booking branch filter.
export const branchKeys = {
  all: ['branches'] as const,
  list: ['branches', 'list'] as const,
  one: (branchId: string) => ['branches', 'one', branchId] as const,
  rooms: (branchId: string) => ['branches', 'rooms', branchId] as const,
  archivedRooms: ['branches', 'archived-rooms'] as const,
  cities: (countryCode: CountryCode) => ['cities', countryCode] as const,
}

/** W-03: the provider's branches. */
export function useBranchList() {
  return useQuery({ queryKey: branchKeys.list, queryFn: catalogueService.branches })
}

/** W-04 header and the room form's branch name and currency. */
export function useBranch(branchId: string) {
  return useQuery({
    queryKey: branchKeys.one(branchId),
    queryFn: () => catalogueService.branch(branchId),
  })
}

/** Rows for W-04's PagedTable: the table loads the pages, this hook only says how. */
export function useBranchRooms(branchId: string) {
  return {
    queryKey: branchKeys.rooms(branchId),
    loadPage: (cursor: string | null) => catalogueService.rooms(branchId, cursor),
  }
}

/** Rows for W-06's PagedTable. */
export function useArchivedRooms() {
  return {
    queryKey: branchKeys.archivedRooms,
    loadPage: (cursor: string | null) => catalogueService.archivedRooms(cursor),
  }
}

/** Cities a branch can be in, for the branch dialog. Changes rarely, so cached for a day. */
export function useCities(countryCode: CountryCode) {
  return useQuery({
    queryKey: branchKeys.cities(countryCode),
    queryFn: () => catalogueService.cities(countryCode),
    staleTime: 24 * 60 * 60_000,
  })
}

function branchMessage(error: unknown) {
  if (error instanceof HttpError) {
    if (error.status === 409) return 'You already have a branch with this name. Use another name.'
    if (isTemporary(error))
      return 'The branch service is not responding. Your details are still here; try again.'
    return error.message
  }
  return 'Could not reach the server. Your details are still here; check your connection and try again.'
}

/** D-07: adds a branch, or saves changes to one when `branchId` is given. */
export function useSaveBranch(branchId?: string) {
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationFn: (input: BranchInput) =>
      branchId
        ? catalogueService.updateBranch(branchId, input)
        : catalogueService.createBranch(input),
    onSuccess: (branch) => {
      queryClient.setQueryData(branchKeys.one(branch.id), branch)
      void queryClient.invalidateQueries({ queryKey: branchKeys.all })
    },
  })
  return {
    save: async (input: BranchInput) => {
      try {
        return await mutation.mutateAsync(input)
      } catch (e) {
        throw new Error(branchMessage(e))
      }
    },
    saving: mutation.isPending,
  }
}

/** D-04: moves a room to the archive. Pending bookings must be decided first (PP-ROOM-S04). */
export function useArchiveRoom(branchId: string) {
  const queryClient = useQueryClient()
  return async (roomId: string) => {
    try {
      await catalogueService.archiveRoom(branchId, roomId)
    } catch (e) {
      if (e instanceof HttpError && e.status === 409)
        throw new Error('This room has pending bookings now. Approve or cancel them first.')
      throw new Error('Could not archive the room. Try again.')
    }
    await queryClient.invalidateQueries({ queryKey: branchKeys.all })
  }
}

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { HttpError } from '@/shared/http/httpClient'
import { isTemporary } from '@/shared/http/temporary'
import {
  discountService,
  type DiscountPackage,
  type PackageInput,
} from '../services/discountService'

// Every key starts with 'discounts', so one invalidation refreshes the list, the panel and the room form's choice.
export const discountKeys = {
  all: ['discounts'] as const,
  list: ['discounts', 'list'] as const,
  active: ['discounts', 'active'] as const,
  one: (packageId: string) => ['discounts', 'one', packageId] as const,
  roomChoices: ['discounts', 'room-choices'] as const,
}

/** Rows for W-07's PagedTable: the table loads the pages, this hook only says how. */
export function usePackageList() {
  return { queryKey: discountKeys.list, loadPage: discountService.packages }
}

/**
 * Whether the provider has any package: the header hides "New package" while the empty state shows it.
 * Reads the list's first page from the same cache as the table, so it costs no extra request.
 */
export function useHasPackages() {
  const query = useInfiniteQuery({
    queryKey: discountKeys.list,
    queryFn: ({ pageParam }) => discountService.packages(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  })
  return query.data ? query.data.pages[0].items.length > 0 : undefined
}

/** One package for the panel. */
export function usePackage(packageId: string | null) {
  return useQuery({
    queryKey: discountKeys.one(packageId ?? ''),
    queryFn: () => discountService.package(packageId!),
    enabled: Boolean(packageId),
  })
}

/** The packages a room can use now (room form W-05). */
export function useActivePackages() {
  return useQuery({ queryKey: discountKeys.active, queryFn: discountService.activePackages })
}

/** Every active room with its current package, for the package form's room list. */
export function useRoomChoices() {
  return useQuery({ queryKey: discountKeys.roomChoices, queryFn: discountService.roomChoices })
}

function saveMessage(error: unknown) {
  if (error instanceof HttpError) {
    if (error.status === 409) return 'You already have a package with this name. Use another name.'
    if (isTemporary(error))
      return 'The discount service is not responding. Your changes are still here; try again.'
    return error.message
  }
  return 'Could not reach the server. Your changes are still here; check your connection and try again.'
}

/** Adds a package, or saves one when `packageId` is given. Rooms and bookings lists refresh too. */
export function useSavePackage(packageId?: string) {
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationFn: (input: PackageInput) =>
      packageId ? discountService.update(packageId, input) : discountService.create(input),
    onSuccess: (saved: DiscountPackage) => {
      queryClient.setQueryData(discountKeys.one(saved.id), saved)
      void queryClient.invalidateQueries({ queryKey: discountKeys.all })
      // A room's discount shows in the branch room lists.
      void queryClient.invalidateQueries({ queryKey: ['branches'] })
    },
  })
  return {
    save: async (input: PackageInput) => {
      try {
        return await mutation.mutateAsync(input)
      } catch (e) {
        throw new Error(saveMessage(e))
      }
    },
    saving: mutation.isPending,
  }
}

/** D-06: ends a package. Throws a plain message the confirm dialog can show. */
export function useEndPackage() {
  const queryClient = useQueryClient()
  return async (packageId: string) => {
    try {
      const ended = await discountService.end(packageId)
      queryClient.setQueryData(discountKeys.one(ended.id), ended)
      void queryClient.invalidateQueries({ queryKey: discountKeys.all })
      void queryClient.invalidateQueries({ queryKey: ['branches'] })
      return ended
    } catch (e) {
      if (e instanceof HttpError && e.status === 409)
        throw new Error('This package has already ended. Close this and look again.')
      throw new Error('Couldn’t end the package. Nothing changed; try again.')
    }
  }
}

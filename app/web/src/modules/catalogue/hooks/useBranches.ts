import {
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query'
import { usePackageSummaries } from '@/modules/discounts'
import { formatDate } from '@/shared/format'
import { BRANCH_COUNTRIES } from '@/shared/config/urls'
import { HttpError, type Page } from '@/shared/http/httpClient'
import {
  catalogueService,
  type ArchivedRoom,
  type Branch,
  type BranchInput,
  type BranchRecord,
  type CountryCode,
  type Room,
} from '../services/catalogueService'
import { refusalMessage } from './refusal'

// Every key starts with 'branches', so one invalidation also refreshes the booking branch filter.
export const branchKeys = {
  all: ['branches'] as const,
  list: ['branches', 'list'] as const,
  one: (branchId: string) => ['branches', 'one', branchId] as const,
  /** The rooms as one list, shared by the branch tile, the branch page's header and its table. */
  roomList: (branchId: string) => ['branches', 'room-list', branchId] as const,
  roomTable: (branchId: string) => ['branches', 'room-table', branchId] as const,
  archivedRooms: ['branches', 'archived-rooms'] as const,
  firstRooms: ['branches', 'first-rooms'] as const,
  cities: (countryCode: CountryCode) => ['cities', countryCode] as const,
}

/** The cities change rarely and Japan's list is long, so they are kept for a day. */
export const citiesQuery = (countryCode: CountryCode) => ({
  queryKey: branchKeys.cities(countryCode),
  queryFn: () => catalogueService.cities(countryCode),
  staleTime: 24 * 60 * 60_000,
})

/**
 * Adds the city's name to a branch: the service sends only its code. Without the names the code is shown, so a
 * branch that was just saved is never reported as failed because of them.
 */
async function withCity(client: QueryClient, { cityId, ...branch }: BranchRecord): Promise<Branch> {
  const cities = await client.fetchQuery(citiesQuery(branch.countryCode)).catch(() => [])
  return { ...branch, city: cities.find((c) => c.id === cityId) ?? { id: cityId, name: cityId } }
}

async function loadBranches(client: QueryClient) {
  const found = await Promise.all(BRANCH_COUNTRIES.map((c) => catalogueService.branches(c)))
  return Promise.all(found.flat().map((branch) => withCity(client, branch)))
}

/**
 * The branch with this id. The page address doesn't say which country it is in, so both are asked. One country's
 * failure doesn't matter when the other has the branch; when neither has it, "not there" is only certain if both
 * answered.
 */
async function loadBranch(client: QueryClient, branchId: string) {
  const answers = await Promise.allSettled(
    BRANCH_COUNTRIES.map((c) => catalogueService.branches(c)),
  )
  const branch = answers
    .flatMap((a) => (a.status === 'fulfilled' ? a.value : []))
    .find((b) => b.id === branchId)
  if (branch) return withCity(client, branch)
  const failure = answers.find((a) => a.status === 'rejected')
  throw failure ? failure.reason : new HttpError(404, { message: 'Branch not found' })
}

/** W-03: the provider's branches in both countries. */
export function useBranchList() {
  const client = useQueryClient()
  return useQuery({ queryKey: branchKeys.list, queryFn: () => loadBranches(client) })
}

/** W-04 header and the room form's branch name, country and currency. */
export function useBranch(branchId: string) {
  const client = useQueryClient()
  return useQuery({
    queryKey: branchKeys.one(branchId),
    queryFn: () => loadBranch(client, branchId),
  })
}

const roomListQuery = (country: CountryCode, branchId: string) => ({
  queryKey: branchKeys.roomList(branchId),
  queryFn: () => catalogueService.rooms(country, branchId),
})

export function useRoomsForBranchSearch(branches: Branch[], searching: boolean) {
  return useQueries({
    queries: branches.map((branch) => ({
      ...roomListQuery(branch.countryCode, branch.id),
      enabled: searching,
      staleTime: 60_000,
    })),
  })
}

export interface RoomTotals {
  roomTypes: number
  /** Room types shared on partner sites through the Partner network. */
  sharedRoomTypes: number
  /** Sum of every room type's quantity. */
  roomCount: number
  /** Cover photo of the first room that has one. */
  coverPhotoUrl: string | null
}

export const roomTotals = (rooms: Room[]): RoomTotals => ({
  roomTypes: rooms.length,
  sharedRoomTypes: rooms.filter((r) => r.onPartnerSites).length,
  roomCount: rooms.reduce((sum, r) => sum + r.count, 0),
  coverPhotoUrl: rooms.find((r) => r.photos.length)?.photos[0].url ?? null,
})

/** The numbers and photo a branch shows about its rooms. No data means "not known", never "no rooms". */
export function useRoomTotals(branch: Pick<Branch, 'id' | 'countryCode'> | undefined) {
  return useQuery({
    ...roomListQuery(branch?.countryCode ?? 'JP', branch?.id ?? ''),
    enabled: branch !== undefined,
    select: roomTotals,
  })
}

/**
 * How far a new provider is: the first branch, and whether any branch has rooms. Stops at the first one that does.
 * Each request is tried once here: this query does the retries.
 */
export function useFirstRooms(enabled: boolean) {
  const client = useQueryClient()
  return useQuery({
    queryKey: branchKeys.firstRooms,
    enabled,
    // Not kept after leaving the page: coming back from adding the rooms would show the old answer for a moment.
    gcTime: 0,
    queryFn: async () => {
      const branches = await client.fetchQuery({
        queryKey: branchKeys.list,
        queryFn: () => loadBranches(client),
        retry: false,
      })
      for (const { id, countryCode } of branches) {
        const rooms = await client.fetchQuery({ ...roomListQuery(countryCode, id), retry: false })
        if (rooms.length) return { branchId: id, hasRooms: true }
      }
      return { branchId: branches[0]?.id ?? null, hasRooms: false }
    },
  })
}

const onePage = <T>(items: T[]): Page<T> => ({ items, nextCursor: null })

/** Rows for W-04's PagedTable. The service sends every room at once: one page, one request with the header. */
export function useBranchRooms(branchId: string, country: CountryCode | undefined) {
  const client = useQueryClient()
  const packages = usePackageSummaries(country)
  return {
    queryKey: branchKeys.roomTable(branchId),
    // Tried once here: the table's own query does the retries.
    loadPage: async () =>
      onePage(await client.fetchQuery({ ...roomListQuery(country!, branchId), retry: false })),
    /** The room's discount package: its name, or null when the room gets no discount. */
    packageName: (room: Room) => {
      if (room.discountPackageId === null) return null
      const found = packages.data?.find((p) => p.id === room.discountPackageId)
      if (!found) return 'Has a package'
      // The service leaves an ended package on its rooms, without the discount.
      if (found.status === 'ENDED') return null
      return found.status === 'ACTIVE'
        ? found.name
        : `${found.name} (from ${formatDate(found.startedAt)})`
    },
  }
}

/** Rows for W-06's PagedTable. */
export function useArchivedRooms() {
  return {
    queryKey: branchKeys.archivedRooms,
    loadPage: async (): Promise<Page<ArchivedRoom>> =>
      onePage(await catalogueService.archivedRooms()),
  }
}

/** Cities a branch can be in, for the branch dialog. */
export function useCities(countryCode: CountryCode) {
  return useQuery(citiesQuery(countryCode))
}

/** D-07: adds a branch, or saves changes to one when `branchId` is given. */
export function useSaveBranch(branchId?: string) {
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationFn: async (input: BranchInput) =>
      withCity(
        queryClient,
        branchId
          ? await catalogueService.updateBranch(branchId, input)
          : await catalogueService.createBranch(input),
      ),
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
        // The HttpError rides along so the form can place field errors; the message is plain words.
        throw new Error(refusalMessage(e, 'branch'), { cause: e })
      }
    },
    saving: mutation.isPending,
  }
}

/**
 * D-04: moves a room to the archive. Answers 'PENDING_BOOKINGS' when the service refuses because some are waiting:
 * they must be decided first (PP-ROOM-S04).
 */
export function useArchiveRoom() {
  const queryClient = useQueryClient()
  return async (country: CountryCode, roomId: string) => {
    try {
      await catalogueService.archiveRoom(country, roomId)
    } catch (e) {
      if (e instanceof HttpError && e.status === 409) return 'PENDING_BOOKINGS' as const
      // Already archived, for example in another tab, or the first answer got lost: what was asked for is done.
      if (!(e instanceof HttpError && e.status === 404))
        throw new Error('Could not archive the room. Try again.')
    }
    await queryClient.invalidateQueries({ queryKey: branchKeys.all })
    return 'ARCHIVED' as const
  }
}

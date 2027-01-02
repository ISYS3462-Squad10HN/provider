import { useState } from 'react'
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query'
import type { CountryCode } from '@/shared/config/countries'
import { BRANCH_COUNTRIES } from '@/shared/config/urls'
import { fieldErrors, HttpError, signedInProviderId, type Page } from '@/shared/http/httpClient'
import { isTemporary } from '@/shared/http/temporary'
import {
  discountService,
  hasEnded,
  toPackage,
  toSummary,
  type BranchRoom,
  type DiscountPackage,
  type PackageInput,
  type Policy,
  type RoomChoice,
  type RoomTransfer,
} from '../services/discountService'

// Every key starts with 'branches': packages show rooms and rooms show packages, so a change to either refreshes both.
export const discountKeys = {
  everything: ['branches'] as const,
  policies: (country: CountryCode) => ['branches', 'packages', 'policies', country] as const,
  rooms: (country: CountryCode) => ['branches', 'packages', 'rooms', country] as const,
  list: ['branches', 'packages', 'list'] as const,
  one: (packageId: string) => ['branches', 'packages', 'one', packageId] as const,
  roomChoices: ['branches', 'packages', 'room-choices'] as const,
}

/**
 * After a change: what is on screen is asked for again. Rooms kept by the room form are dropped, because the form
 * starts from them and Save would put the old package back.
 */
function refresh(client: QueryClient) {
  client.removeQueries({ queryKey: ['catalogue', 'room'] })
  void client.invalidateQueries({ queryKey: discountKeys.everything })
}

const policiesQuery = (country: CountryCode) => ({
  queryKey: discountKeys.policies(country),
  queryFn: () => discountService.policies(country),
})

const roomsQuery = (country: CountryCode) => ({
  queryKey: discountKeys.rooms(country),
  queryFn: () => discountService.rooms(country),
})

/**
 * Both countries' packages and rooms, tried once here: the query around it does the retries. Retrying in both would
 * ask a service that is down nine times before saying so.
 *
 * All or nothing: a missing part would show packages with too few rooms.
 */
const loadCountries = (client: QueryClient) =>
  Promise.all(
    BRANCH_COUNTRIES.map(async (country) => {
      const [policies, rooms] = await Promise.all([
        client.fetchQuery({ ...policiesQuery(country), retry: false }),
        client.fetchQuery({ ...roomsQuery(country), retry: false }),
      ])
      return { country, policies, rooms }
    }),
  )

const statusOrder = ['ACTIVE', 'SCHEDULED', 'ENDED']

/** Active first, then scheduled, then ended; newest first within each group. */
const listOrder = (a: DiscountPackage, b: DiscountPackage) =>
  statusOrder.indexOf(a.status) - statusOrder.indexOf(b.status) ||
  Date.parse(b.startedAt) - Date.parse(a.startedAt)

const loadPackages = async (client: QueryClient) =>
  (await loadCountries(client))
    .flatMap(({ country, policies, rooms }) => policies.map((p) => toPackage(country, p, rooms)))
    .sort(listOrder)

/** Rows for W-07's PagedTable. The service sends every package at once: one page. */
export function usePackageList() {
  const client = useQueryClient()
  return {
    queryKey: discountKeys.list,
    loadPage: async (): Promise<Page<DiscountPackage>> => ({
      items: await loadPackages(client),
      nextCursor: null,
    }),
  }
}

/**
 * Whether the provider has any package: the header hides "New package" while the empty state shows it.
 * Reads the list's first page from the same cache as the table, so it costs no extra request.
 */
export function useHasPackages() {
  const { queryKey, loadPage } = usePackageList()
  const query = useInfiniteQuery({
    queryKey,
    queryFn: loadPage,
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  })
  return query.data ? query.data.pages[0].items.length > 0 : undefined
}

/** One package for the panel. The address doesn't say its country, so it is looked up among all of them. */
export function usePackage(packageId: string | null) {
  const client = useQueryClient()
  return useQuery({
    queryKey: discountKeys.one(packageId ?? ''),
    queryFn: async () => {
      const found = (await loadPackages(client)).find((p) => p.id === packageId)
      if (!found) throw new HttpError(404, { message: 'Discount package not found' })
      return found
    },
    enabled: Boolean(packageId),
  })
}

/** The country's packages, ended ones too, without their rooms (room form W-05 and the branch's room list). */
export function usePackageSummaries(country: CountryCode | undefined) {
  return useQuery({
    ...policiesQuery(country ?? 'JP'),
    enabled: country !== undefined,
    select: (policies) => policies.map((p) => toSummary(country!, p)),
  })
}

function assignedPackage(id: string | undefined, policies: Policy[]) {
  if (!id) return null
  const policy = policies.find((p) => p.policyId === id)
  if (policy && hasEnded(policy)) return null
  return { id, name: policy?.packageName ?? 'another package' }
}

/** Every active room with its current package, for the package form's room list. */
export function useRoomChoices() {
  const client = useQueryClient()
  return useQuery({
    queryKey: discountKeys.roomChoices,
    queryFn: async (): Promise<RoomChoice[]> =>
      (await loadCountries(client)).flatMap(({ country, policies, rooms }) =>
        rooms.map(({ room, branchName }) => {
          // An ended package gives no discount, so the room counts as having none.
          const current = assignedPackage(room.policyId, policies)
          return {
            id: room.roomId,
            countryCode: country,
            name: room.name,
            branchName,
            nightlyPrice: room.nightlyPrice,
            currency: room.currency,
            packageId: current?.id ?? null,
            packageName: current?.name ?? null,
          }
        }),
      ),
  })
}

/** Why a package wasn't saved, in our words. The catalogue service's own are short and for developers. */
function refusalMessage(error: unknown) {
  if (!(error instanceof HttpError))
    return 'Could not reach the server. Your changes are still here; check your connection and try again.'
  if (isTemporary(error))
    return 'The discount service is not responding. Your changes are still here; try again.'
  if (error.status === 403) return 'This account isn’t allowed to change discount packages.'
  if (error.status === 404)
    return 'This package or one of its rooms is no longer there. Close this and look again.'
  if (error.status === 409)
    return 'This package has ended, so it can’t be changed. Close this and look again.'
  // A new provider hasn't chosen a category yet: sign-up doesn't ask for one.
  if (error.status === 400 && /provider (category|profile) first/i.test(error.message))
    return 'Your profile isn’t complete yet. Open Profile, choose your category and save, then try again.'
  return error.message
}

/** The package itself is on the server, but its rooms weren't saved. */
class RoomsNotSaved extends Error {
  constructor(cause: unknown) {
    super('Rooms not saved', { cause })
  }
}

export class UnavailableRooms extends Error {
  readonly roomIds: string[]

  constructor(roomIds: string[]) {
    super('Remove the unavailable rooms and try again.')
    this.roomIds = roomIds
  }
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** The name and the discount. What our form doesn't show (description, dates) is sent back as it was. */
async function savePolicy(
  input: PackageInput,
  id: string | undefined,
  policies: Policy[],
  asProvider: string | null,
) {
  const { countryCode: country, name, percentage } = input
  // The service refuses a name already in use and a change to an ended package; asking first says so before anything
  // is sent. What the form doesn't show also comes from here.
  const current = policies.find((p) => p.policyId === id)
  if (id && !current) throw new HttpError(404, { message: 'Discount package not found' })
  if (current && hasEnded(current)) throw new HttpError(409, { message: 'Package has ended' })
  if (policies.some((p) => p.policyId !== id && !hasEnded(p) && sameName(p.packageName, name)))
    throw new HttpError(409, { errors: [{ field: 'packageName', message: 'Already used' }] })

  const body = {
    packageName: name,
    description: current?.description,
    discountPercentage: percentage,
    startsOn: current?.startsOn,
    endsOn: current?.endsOn,
    active: true,
  }
  if (!current) return discountService.createPolicy(country, body, { asProvider })
  if (current.packageName === name && current.discountPercentage === percentage) return current
  return discountService.updatePolicy(country, current.policyId, body, { asProvider })
}

async function inspectAssignments(
  { countryCode: country, roomIds }: PackageInput,
  target: string | undefined,
  asProvider: string | null,
) {
  const as = { asProvider }
  const [policies, rooms] = await Promise.all([
    discountService.policies(country, as),
    discountService.rooms(country, as),
  ])
  const selected = new Set(roomIds)
  const chosen = rooms.filter(({ room }) => selected.has(room.roomId))
  const available = new Set(chosen.map(({ room }) => room.roomId))
  const unavailable = roomIds.filter((id) => !available.has(id))
  if (unavailable.length) throw new UnavailableRooms(unavailable)

  const transfers = chosen.flatMap(({ room, branchName }): RoomTransfer[] => {
    const current = assignedPackage(room.policyId, policies)
    return current && current.id !== target
      ? [
          {
            id: room.roomId,
            name: room.name,
            branchName,
            packageId: current.id,
            packageName: current.name,
          },
        ]
      : []
  })
  return { rooms, chosen, policies, transfers }
}

const sameTransfers = (current: RoomTransfer[], confirmed: RoomTransfer[]) =>
  current.length === confirmed.length &&
  current.every((room) =>
    confirmed.some((previous) => previous.id === room.id && previous.packageId === room.packageId),
  )

type SaveResult =
  | { kind: 'saved'; package: DiscountPackage }
  | { kind: 'reconfirm'; transfers: RoomTransfer[]; packageAdded: boolean }

/** Gives the package to the chosen rooms and takes it from the others, in one guarded request. */
async function saveRooms(
  { countryCode: country, roomIds }: PackageInput,
  { policyId }: Policy,
  { rooms, chosen }: Awaited<ReturnType<typeof inspectAssignments>>,
  asProvider: string | null,
): Promise<BranchRoom[]> {
  const selected = new Set(roomIds)
  if (rooms.every(({ room }) => selected.has(room.roomId) === (room.policyId === policyId))) {
    return rooms
  }
  const expectedPolicies = Object.fromEntries(
    chosen.map(({ room }) => [room.roomId, room.policyId ?? null]),
  )
  await discountService.savePackageRooms(
    country,
    policyId,
    chosen.map(({ room }) => room.roomId),
    expectedPolicies,
    { asProvider },
  )
  return chosen.map((r) => ({ ...r, room: { ...r.room, policyId } }))
}

/**
 * Adds a package, or saves one when `packageId` is given: first the package, then its rooms. When the rooms fail,
 * `added` is the new package, and Save again continues with it instead of adding a second one.
 */
export function useSavePackage(packageId?: string) {
  const queryClient = useQueryClient()
  const [added, setAdded] = useState<string | undefined>()
  const mutation = useMutation({
    mutationFn: async ({
      input,
      providerId,
      confirmed,
    }: {
      input: PackageInput
      providerId: string | null
      confirmed: RoomTransfer[]
    }): Promise<SaveResult> => {
      const target = packageId ?? added
      const assignments = await inspectAssignments(input, target, providerId)
      if (!sameTransfers(assignments.transfers, confirmed)) {
        return { kind: 'reconfirm', transfers: assignments.transfers, packageAdded: Boolean(added) }
      }
      const policy = await savePolicy(input, target, assignments.policies, providerId)
      if (!packageId) setAdded(policy.policyId)
      try {
        const rooms = await saveRooms(input, policy, assignments, providerId)
        return { kind: 'saved', package: toPackage(input.countryCode, policy, rooms) }
      } catch (error) {
        if (
          error instanceof HttpError &&
          error.status === 409 &&
          fieldErrors(error).expectedPolicies
        ) {
          try {
            const latest = await inspectAssignments(input, policy.policyId, providerId)
            return { kind: 'reconfirm', transfers: latest.transfers, packageAdded: !packageId }
          } catch (refreshError) {
            throw new RoomsNotSaved(refreshError)
          }
        }
        throw new RoomsNotSaved(error)
      }
    },
    onSuccess: (result, { providerId }) => {
      if (result.kind === 'saved' && signedInProviderId() === providerId)
        queryClient.setQueryData(discountKeys.one(result.package.id), result.package)
    },
    // Also after a failure: part of it may be saved.
    onSettled: () => refresh(queryClient),
  })
  return {
    save: async (input: PackageInput, confirmed: RoomTransfer[]) => {
      try {
        return await mutation.mutateAsync({ input, confirmed, providerId: signedInProviderId() })
      } catch (e) {
        if (e instanceof RoomsNotSaved) {
          // Say what is already saved, so Save again doesn't look risky.
          const saved = packageId
            ? 'The name and discount are saved, but the rooms aren’t.'
            : 'The package is added, but its rooms aren’t in it yet.'
          const message =
            e.cause instanceof UnavailableRooms ? e.cause.message : refusalMessage(e.cause)
          throw new Error(`${saved} ${message}`, { cause: e.cause })
        }
        // The cause carries information the form can place next to the relevant field or room.
        throw new Error(e instanceof UnavailableRooms ? e.message : refusalMessage(e), { cause: e })
      }
    },
    saving: mutation.isPending,
    /** The package is on the server already, so its country can't change any more. */
    isAdded: added !== undefined,
  }
}

/** D-06: ends a package. Throws a plain message the confirm dialog can show. */
export function useEndPackage() {
  const queryClient = useQueryClient()
  return async ({ id, countryCode }: Pick<DiscountPackage, 'id' | 'countryCode'>) => {
    const providerId = signedInProviderId()
    const as = { asProvider: providerId }
    try {
      // Ending saves the whole package, so it starts from what the service holds now.
      const current = (await discountService.policies(countryCode, as)).find(
        (p) => p.policyId === id,
      )
      if (!current || hasEnded(current)) throw new HttpError(409, { message: 'Package has ended' })
      const { packageName, description, discountPercentage, startsOn, endsOn } = current
      const body = { packageName, description, discountPercentage, startsOn, endsOn, active: false }
      const ended = toPackage(
        countryCode,
        await discountService.updatePolicy(countryCode, id, body, as),
        [],
      )
      if (signedInProviderId() === providerId) queryClient.setQueryData(discountKeys.one(id), ended)
      return ended
    } catch (e) {
      if (e instanceof HttpError && e.status === 409)
        throw new Error('This package has already ended. Close this and look again.')
      throw new Error('Couldn’t end the package. Try again.')
    } finally {
      refresh(queryClient)
    }
  }
}

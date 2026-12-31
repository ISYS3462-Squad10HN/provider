import type { CountryCode } from '@/shared/config/countries'
import { urls } from '@/shared/config/urls'
import { httpClient } from '@/shared/http/httpClient'

/**
 * Active packages apply to new bookings, scheduled ones will from their first day; ended ones are kept for the record
 * (ERD DISCOUNT_POLICY).
 */
export type PackageStatus = 'SCHEDULED' | 'ACTIVE' | 'ENDED'

/** A room that uses a package, with what the panel shows about it. */
export interface PackageRoom {
  id: string
  name: string
  branchId: string
  branchName: string
  nightlyPrice: number
  currency: string
  coverPhotoUrl: string | null
}

/** A package without its rooms: enough to name it. */
export interface PackageSummary {
  id: string
  /** The service keeps the countries apart, so a package is for rooms in one of them. */
  countryCode: CountryCode
  name: string
  /** Off the nightly price for Premium customers; more than 0, up to 100 (contract DiscountPolicy). */
  percentage: number
  status: PackageStatus
  /** The first day; in the future while the package is scheduled. */
  startedAt: string
  endedAt: string | null
  /** The last day (yyyy-mm-dd), when the package was given one. Ours run until someone ends them. */
  endsOn: string | null
}

export interface RoomTransfer {
  id: string
  name: string
  branchName: string
  packageId: string
  packageName: string
}

export interface DiscountPackage extends PackageSummary {
  /** Rooms that use it now, or will from its first day; empty once ended (the rooms went back to their normal price). */
  rooms: PackageRoom[]
}

/** What the package form saves: a room can have one package, so choosing a room moves it here. */
export interface PackageInput {
  countryCode: CountryCode
  name: string
  percentage: number
  roomIds: string[]
}

/** Every active room, for the form's room list, with the package it uses now. */
export interface RoomChoice {
  id: string
  countryCode: CountryCode
  name: string
  branchName: string
  nightlyPrice: number
  currency: string
  packageId: string | null
  packageName: string | null
}

// ---- What the catalogue service sends. Empty fields are left out, not sent as null. ----

export interface Policy {
  policyId: string
  packageName: string
  description?: string
  discountPercentage: number
  startsOn?: string
  endsOn?: string
  active: boolean
  createdAt: string
  endedAt?: string
}

type PolicyBody = Omit<Policy, 'policyId' | 'createdAt' | 'endedAt'>

/** The part of a room this module shows. */
export interface RoomRecord {
  roomId: string
  branchId: string
  name: string
  nightlyPrice: number
  currency: string
  policyId?: string
  images: { url: string }[]
}

export interface BranchRoom {
  branchName: string
  room: RoomRecord
}

/** Today in the package's country; Japan and Korea share one time zone. */
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' })

/** Ended by someone, or past its last day: the service gives no discount either way. */
export const hasEnded = (policy: Policy) =>
  !policy.active || (policy.endsOn !== undefined && policy.endsOn < today())

/** Not over, but its first day is still to come: the service gives no discount yet. */
const isScheduled = (policy: Policy) =>
  !hasEnded(policy) && policy.startsOn !== undefined && policy.startsOn > today()

export const toSummary = (countryCode: CountryCode, policy: Policy): PackageSummary => ({
  id: policy.policyId,
  countryCode,
  name: policy.packageName,
  percentage: policy.discountPercentage,
  status: hasEnded(policy) ? 'ENDED' : isScheduled(policy) ? 'SCHEDULED' : 'ACTIVE',
  startedAt: policy.startsOn ?? policy.createdAt,
  endedAt: policy.endedAt ?? (hasEnded(policy) ? policy.endsOn : null) ?? null,
  endsOn: policy.endsOn ?? null,
})

/** The service leaves an ended package on its rooms, without the discount. We show such a package with no rooms. */
export const toPackage = (
  countryCode: CountryCode,
  policy: Policy,
  rooms: BranchRoom[],
): DiscountPackage => ({
  ...toSummary(countryCode, policy),
  rooms: hasEnded(policy)
    ? []
    : rooms
        .filter(({ room }) => room.policyId === policy.policyId)
        .map(({ room, branchName }) => ({
          id: room.roomId,
          name: room.name,
          branchId: room.branchId,
          branchName,
          nightlyPrice: room.nightlyPrice,
          currency: room.currency,
          coverPhotoUrl: room.images[0]?.url ?? null,
        })),
})

/** `asProvider`: a save takes several requests, all for the provider who pressed Save. */
type As = { asProvider?: string | null }

// The only part of the discounts module that talks to the backend: the catalogue service's packages ("policies")
// and the package each room has. Every request names the country.
export const discountService = {
  /** Active and ended. */
  policies: (country: CountryCode, as?: As) =>
    httpClient.get<Policy[]>(urls.catalogue.policies(country), as),

  createPolicy: (country: CountryCode, body: PolicyBody, as?: As) =>
    httpClient.post<Policy>(urls.catalogue.policies(country), body, as),

  /** Also ends a package: `active` false. */
  updatePolicy: (country: CountryCode, policyId: string, body: PolicyBody, as?: As) =>
    httpClient.put<Policy>(urls.catalogue.policy(country, policyId), body, as),

  /** Every active room in the country, with its branch's name. */
  rooms: async (country: CountryCode, as?: As): Promise<BranchRoom[]> => {
    const branches = await httpClient.get<{ branchId: string; name: string }[]>(
      urls.catalogue.branches(country),
      as,
    )
    const lists = await Promise.all(
      branches.map(async (branch) =>
        (
          await httpClient.get<RoomRecord[]>(urls.catalogue.rooms(country, branch.branchId), as)
        ).map((room) => ({ branchName: branch.name, room })),
      ),
    )
    return lists.flat()
  },

  /** These rooms use the package and no others. All or nothing; a room leaves the package it had. */
  savePackageRooms: (
    country: CountryCode,
    policyId: string,
    roomIds: string[],
    expectedPolicies: Record<string, string | null>,
    as?: As,
  ) =>
    httpClient.put<void>(
      urls.catalogue.policyRooms(country, policyId),
      { roomIds, expectedPolicies },
      as,
    ),
}

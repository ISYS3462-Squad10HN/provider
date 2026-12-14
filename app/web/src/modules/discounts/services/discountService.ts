import { httpClient, type Page } from '@/shared/http/httpClient'
import { urls } from '@/shared/config/urls'

/** Active packages apply to new bookings; ended ones are kept for the record (ERD DISCOUNT_POLICY). */
export type PackageStatus = 'ACTIVE' | 'ENDED'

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

export interface DiscountPackage {
  id: string
  name: string
  /** Off the nightly price for Premium customers; more than 0, up to 100 (contract DiscountPolicy). */
  percentage: number
  status: PackageStatus
  createdAt: string
  endedAt: string | null
  /** Rooms that use it now; empty once ended (the rooms went back to their normal price). */
  rooms: PackageRoom[]
}

/** What the package form saves: a room can have one package, so choosing a room moves it here. */
export interface PackageInput {
  name: string
  percentage: number
  roomIds: string[]
}

/** Every active room, for the form's room list, with the package it uses now. */
export interface RoomChoice {
  id: string
  name: string
  branchName: string
  nightlyPrice: number
  currency: string
  packageId: string | null
  packageName: string | null
}

// The only part of the discounts module that talks to the backend.
export const discountService = {
  packages: (cursor: string | null) =>
    httpClient.get<Page<DiscountPackage>>(urls.discounts.packages, { query: { cursor } }),

  /** Active packages only, for the room form's choice (W-05). */
  activePackages: () =>
    httpClient.get<DiscountPackage[]>(urls.discounts.packages, { query: { status: 'ACTIVE' } }),

  package: (packageId: string) => httpClient.get<DiscountPackage>(urls.discounts.one(packageId)),

  create: (input: PackageInput) => httpClient.post<DiscountPackage>(urls.discounts.packages, input),

  update: (packageId: string, input: PackageInput) =>
    httpClient.put<DiscountPackage>(urls.discounts.one(packageId), input),

  /** Ends the program (PP-DISCOUNT-S01); bookings already made keep their price. */
  end: (packageId: string) => httpClient.post<DiscountPackage>(urls.discounts.end(packageId)),

  roomChoices: () => httpClient.get<RoomChoice[]>(urls.discounts.rooms),
}

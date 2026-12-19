import { urls } from '@/shared/config/urls'
import { httpClient, type Page } from '@/shared/http/httpClient'

export type RoomType = 'BUNK_BED' | 'SINGLE_TWIN_BED' | 'DOUBLE_BED'

/** The 7 amenities of the data model. The CP contract lists the first 4 so far. */
export type Amenity =
  | 'FREE_WIFI'
  | 'KITCHEN'
  | 'WASHING_MACHINE'
  | 'PETS_ALLOWED'
  | 'PRIVATE_BATHROOM'
  | 'AIR_CONDITIONING'
  | 'DISABLED_FACILITIES'

export interface RoomPhoto {
  id: string
  url: string
  name: string
  /** Alt text, read by screen readers on the Customer Portal. */
  description: string
}

export interface Room {
  id: string
  branchId: string
  branchName: string
  name: string
  description: string
  type: RoomType
  count: number
  maxGuests: number
  nightlyPrice: number
  currency: string
  amenities: Amenity[]
  discountPackageId: string | null
  onPartnerSites: boolean
  /** In display order; the first is the cover. */
  photos: RoomPhoto[]
}

export interface RoomUpdate {
  name: string
  description: string
  type: RoomType
  count: number
  maxGuests: number
  nightlyPrice: number
  amenities: Amenity[]
  discountPackageId: string | null
  onPartnerSites: boolean
  /** Photos to keep, in order, with their descriptions. New files are uploaded first, then listed here. */
  photos: { id: string; description: string }[]
}

/** The squad's sub-region: branches can only be in these two countries (PP-ROOM-S01). */
export type CountryCode = 'JP' | 'KR'

export interface City {
  id: string
  name: string
}

export interface Branch {
  id: string
  name: string
  countryCode: CountryCode
  city: City
  /** Street and district, without the city. */
  address: string
  /** Prices of the branch's rooms are in this currency (JPY in Japan, KRW in Korea). */
  currency: string
  roomTypes: number
  /** Room types shared on partner sites through the Partner network. */
  sharedRoomTypes: number
  /** Sum of every room type's quantity. */
  roomCount: number
  pendingBookings: number
  /** Cover photo of the branch's first room, if any. */
  coverPhotoUrl: string | null
}

export interface BranchInput {
  name: string
  countryCode: CountryCode
  cityId: string
  address: string
}

/** One row of a branch's room list (W-04). */
export interface RoomSummary {
  id: string
  name: string
  type: RoomType
  count: number
  maxGuests: number
  nightlyPrice: number
  currency: string
  amenities: Amenity[]
  discountPackageName: string | null
  /** Shown on partner booking sites through the Partner network (PMS). */
  onPartnerSites: boolean
  coverPhotoUrl: string | null
  /** Pending bookings block archiving (PP-ROOM-S04). */
  pendingBookings: number
}

export interface ArchivedRoom {
  id: string
  name: string
  branchId: string
  branchName: string
  count: number
  coverPhotoUrl: string | null
  archivedAt: string
}

// The only part of the catalogue module that talks to the backend.
export const catalogueService = {
  branches: () => httpClient.get<Branch[]>(urls.branches.list),

  branch: (branchId: string) => httpClient.get<Branch>(urls.branches.one(branchId)),

  createBranch: (input: BranchInput) => httpClient.post<Branch>(urls.branches.list, input),

  updateBranch: (branchId: string, input: BranchInput) =>
    httpClient.put<Branch>(urls.branches.one(branchId), input),

  cities: (countryCode: CountryCode) =>
    httpClient.get<City[]>(urls.cities, { query: { country: countryCode } }),

  rooms: (branchId: string, cursor: string | null) =>
    httpClient.get<Page<RoomSummary>>(urls.branches.rooms(branchId), { query: { cursor } }),

  archiveRoom: (branchId: string, roomId: string) =>
    httpClient.post<void>(urls.branches.roomArchive(branchId, roomId)),

  archivedRooms: (cursor: string | null) =>
    httpClient.get<Page<ArchivedRoom>>(urls.rooms.archived, { query: { cursor } }),

  room: (branchId: string, roomId: string) =>
    httpClient.get<Room>(urls.branches.room(branchId, roomId)),

  // The room save takes up to three requests; each acts for the provider who pressed Save (`asProvider`).
  createRoom: (branchId: string, room: Omit<RoomUpdate, 'photos'>, asProvider?: string | null) =>
    httpClient.post<Room>(urls.branches.rooms(branchId), { ...room, photos: [] }, { asProvider }),

  updateRoom: (branchId: string, roomId: string, update: RoomUpdate, asProvider?: string | null) =>
    httpClient.put<Room>(urls.branches.room(branchId, roomId), update, { asProvider }),

  uploadPhotos: (branchId: string, roomId: string, files: File[], asProvider?: string | null) => {
    const form = new FormData()
    files.forEach((file) => form.append('photos', file))
    return httpClient.post<RoomPhoto[]>(urls.branches.roomPhotos(branchId, roomId), form, {
      asProvider,
    })
  },
}

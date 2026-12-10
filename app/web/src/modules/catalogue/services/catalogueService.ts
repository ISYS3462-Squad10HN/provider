import { urls } from '@/shared/config/urls'
import { httpClient } from '@/shared/http/httpClient'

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

export interface DiscountPackage {
  id: string
  name: string
}

// The only part of the catalogue module that talks to the backend.
export const catalogueService = {
  room: (branchId: string, roomId: string) =>
    httpClient.get<Room>(urls.branches.room(branchId, roomId)),

  updateRoom: (branchId: string, roomId: string, update: RoomUpdate) =>
    httpClient.put<Room>(urls.branches.room(branchId, roomId), update),

  uploadPhotos: (branchId: string, roomId: string, files: File[]) => {
    const form = new FormData()
    files.forEach((file) => form.append('photos', file))
    return httpClient.post<RoomPhoto[]>(urls.branches.roomPhotos(branchId, roomId), form)
  },

  discountPackages: () => httpClient.get<DiscountPackage[]>(urls.discounts.packages),
}

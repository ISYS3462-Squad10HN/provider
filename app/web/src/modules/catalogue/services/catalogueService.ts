import { urls } from '@/shared/config/urls'
import { httpClient, type Page } from '@/shared/http/httpClient'

/** The room types of the CP–PP contract and the data model: single and twin are one type. */
export type RoomType = 'SINGLE_TWIN_BED' | 'DOUBLE_BED' | 'BUNK_BED'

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

/** The SRS's four provider categories (§2.3); customers filter by them. */
export type ProviderCategory = 'RESORT' | 'HOTEL' | 'MOTEL_HOSTEL' | 'HOMESTAY'

/** W-12's search, as the URL holds it. The term and the three filter lists combine with OR (PP-SEARCH-M01). */
export interface RoomSearchQuery {
  q: string
  countryCode: CountryCode
  cityId: string
  /** yyyy-mm-dd */
  checkIn: string
  checkOut: string
  adults: number
  children: number
  rooms: number
  categories: ProviderCategory[]
  roomTypes: RoomType[]
  amenities: Amenity[]
}

export interface ProviderRatingStatistics {
  providerId: string
  overallRating?: number | null
  overallRatingCount: number
  subcategories?: {
    category: 'SERVICE' | 'FRIENDLINESS' | 'ROOM'
    averageScore?: number | null
    ratingCount?: number | null
    presetOptions?: {
      starGroup: '1_2_STARS' | '3_STARS' | '4_5_STARS'
      optionCode?: string
      label: string
      selectionCount: number
      percentage: number
    }[]
  }[]
}

function ratingStatistics(ids: string[], asProvider?: string) {
  return httpClient.get<ProviderRatingStatistics[]>('/search/ratings', {
    query: { providerIds: ids.join(',') },
    asProvider,
  })
}

export interface RatingSummary {
  /** Out of 5. */
  overall: number
  count: number
}

/** One provider in one city (the contract's RoomSearchReply item, plus the rating CP shares for providers). */
export interface SearchResult {
  providerId: string
  providerName: string
  category: ProviderCategory
  logoUrl: string | null
  city: string
  countryCode: CountryCode
  roomTypes: RoomType[]
  amenities: Amenity[]
  /** Rooms free for the dates, across the provider's branches in the city. */
  roomsFree: number
  /** Cheapest room per night. */
  fromPrice: number
  currency: string
  /** Null until a customer has rated the provider. */
  rating?: RatingSummary | null
}

export interface SearchPage extends Page<SearchResult> {
  /** Part of the search (a shard or a partner squad) didn't answer, so the list may be missing providers. */
  partial: boolean
}

export interface ProviderRoom {
  id: string
  name: string
  type: RoomType
  amenities: Amenity[]
  /** Free for the dates. */
  freeCount: number
  totalCount: number
  nightlyPrice: number
  currency: string
  photos: { url: string; description: string }[]
  /** The branch the room is in (contract ProviderRoomsReply `branchAddress`). */
  branchAddress: string
}

/** The three criteria customers rate (PP-RATE), each out of 5. */
export interface ProviderRatings extends RatingSummary {
  service: number | null
  friendliness: number | null
  room: number | null
}

export interface RatingComment {
  id: string
  text: string
  createdAt: string
}

/** W-13: one provider's rooms for the dates, read-only, with its ratings (PP-SEARCH-S02, S03). */
export interface ProviderRooms {
  providerId: string
  providerName: string
  category: ProviderCategory
  logoUrl: string | null
  city: string
  countryCode: CountryCode
  rooms: ProviderRoom[]
  ratings?: ProviderRatings | null
  comments?: RatingComment[]
}

/** The stay W-13 shows rooms for: W-12's dates and guests. */
export type Stay = Pick<RoomSearchQuery, 'checkIn' | 'checkOut' | 'adults' | 'children' | 'rooms'>

const list = (values: string[]) => (values.length > 0 ? values.join(',') : undefined)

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

  comments: (id: string, cursor: string | null) =>
    httpClient.get<{ items: { comment?: string | null; createdAt: string }[]; nextCursor?: string | null }>(
      urls.search.provider(id) + '/comments', { query: { cursor } },
    ),

  ratingStatistics,

  ratings: async (ids: string[]): Promise<Record<string, ProviderRatings | null>> => {
    const rows = await ratingStatistics(ids)
    return Object.fromEntries(rows.map(row => {
      const score = (name: string) => row.subcategories?.find(c => c.category === name)?.averageScore ?? null
      return [row.providerId, row.overallRating == null ? null : {
        overall: row.overallRating, count: row.overallRatingCount, service: score('SERVICE'),
        friendliness: score('FRIENDLINESS'), room: score('ROOM'),
      }]
    }))
  },

  searchRooms: (query: RoomSearchQuery, cursor: string | null) =>
    httpClient.get<SearchPage>(urls.search.rooms, {
      query: {
        q: query.q.trim() || undefined,
        country: query.countryCode,
        city: query.cityId,
        checkIn: query.checkIn,
        checkOut: query.checkOut,
        adults: query.adults,
        children: query.children,
        rooms: query.rooms,
        categories: list(query.categories),
        roomTypes: list(query.roomTypes),
        amenities: list(query.amenities),
        cursor,
      },
    }),

  /** The rooms in the city searched, when the provider has branches in several. */
  providerRooms: (providerId: string, stay: Stay, cityId: string) =>
    httpClient.get<ProviderRooms>(urls.search.provider(providerId), {
      query: { ...stay, city: cityId || undefined },
    }),

  uploadPhotos: (branchId: string, roomId: string, files: File[], asProvider?: string | null) => {
    const form = new FormData()
    files.forEach((file) => form.append('photos', file))
    return httpClient.post<RoomPhoto[]>(urls.branches.roomPhotos(branchId, roomId), form, {
      asProvider,
    })
  },
}

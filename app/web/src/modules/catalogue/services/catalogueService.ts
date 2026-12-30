import type { CountryCode } from '@/shared/config/countries'
import { BRANCH_COUNTRIES, urls } from '@/shared/config/urls'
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

/** What the room form saves; the photos have requests of their own. */
export interface RoomInput {
  name: string
  description: string
  type: RoomType
  count: number
  maxGuests: number
  nightlyPrice: number
  amenities: Amenity[]
  discountPackageId: string | null
  onPartnerSites: boolean
}

export type { CountryCode }

export interface City {
  /** The squad's city code, e.g. "JP-OSA". */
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
}

export interface BranchInput {
  name: string
  countryCode: CountryCode
  cityId: string
  address: string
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

/** One provider in one city (the contract's RoomSearchReply item). Its rating is a call of its own: `ratings`. */
export interface SearchResult {
  providerId: string
  providerName: string
  category: ProviderCategory
  /** Left out when there is none. */
  logoUrl?: string | null
  city: string
  countryCode: CountryCode
  roomTypes: RoomType[]
  amenities: Amenity[]
  /** Rooms free for the dates, across the provider's branches in the city. */
  roomsFree: number
  /** Cheapest room per night. */
  fromPrice: number
  currency: string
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

/** What customers gave a provider, out of 5; a score is null while nobody has rated it (`count` 0). */
export interface ProviderRatings {
  overall: number | null
  count: number
  service: number | null
  friendliness: number | null
  room: number | null
}

export interface RatingComment {
  text: string
  createdAt: string
}

/** W-13: one provider's rooms for the dates, read-only (PP-SEARCH-S02, S03). */
export interface ProviderRooms {
  providerId: string
  providerName: string
  category: ProviderCategory
  logoUrl?: string | null
  city: string
  countryCode: CountryCode
  rooms: ProviderRoom[]
}

/** The stay W-13 shows rooms for: W-12's dates and guests. */
export type Stay = Pick<RoomSearchQuery, 'checkIn' | 'checkOut' | 'adults' | 'children' | 'rooms'>

const list = (values: string[]) => (values.length > 0 ? values.join(',') : undefined)

// ---- What the catalogue service sends. Empty fields are left out, not sent as null. ----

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

function ratingStatistics(providerIds: string[], asProvider?: string) {
  return httpClient.get<ProviderRatingStatistics[]>(urls.search.ratings, {
    query: { providerIds: providerIds.join(',') },
    asProvider,
  })
}

interface CatalogueComments {
  /** A review can have stars and no words. */
  items: { comment?: string | null; createdAt: string }[]
  nextCursor?: string | null
}

interface CatalogueMarket {
  cityCode: string
  name: string
}

interface CatalogueBranch {
  branchId: string
  name: string
  address: string
  cityCode: string
  currency: string
}

export interface CatalogueRoom {
  roomId: string
  branchId: string
  name: string
  roomType: RoomType
  description?: string
  sharedOnPartnerSites: boolean
  listedQuantity: number
  maxGuests: number
  nightlyPrice: number
  currency: string
  amenities: Amenity[]
  policyId?: string
  images: { imageId: string; url: string; caption?: string }[]
}

interface CatalogueArchivedRoom {
  roomId: string
  name: string
  branchId: string
  branchName: string
  listedQuantity: number
  coverPhoto?: string
  archivedAt: string
}

/** A branch as the service sends it: the city is a code, its name is in the list of cities. */
export type BranchRecord = Omit<Branch, 'city'> & { cityId: string }

const toBranch = (countryCode: CountryCode, b: CatalogueBranch): BranchRecord => ({
  id: b.branchId,
  name: b.name,
  countryCode,
  cityId: b.cityCode,
  address: b.address,
  currency: b.currency,
})

const toRoom = (r: CatalogueRoom): Room => ({
  id: r.roomId,
  branchId: r.branchId,
  name: r.name,
  description: r.description ?? '',
  type: r.roomType,
  count: r.listedQuantity,
  maxGuests: r.maxGuests,
  nightlyPrice: r.nightlyPrice,
  currency: r.currency,
  amenities: r.amenities,
  discountPackageId: r.policyId ?? null,
  onPartnerSites: r.sharedOnPartnerSites,
  photos: r.images.map((image, i) => ({
    id: image.imageId,
    url: image.url,
    name: `Photo ${i + 1}`,
    description: image.caption ?? '',
  })),
})

const toArchivedRoom = (r: CatalogueArchivedRoom): ArchivedRoom => ({
  id: r.roomId,
  name: r.name,
  branchId: r.branchId,
  branchName: r.branchName,
  count: r.listedQuantity,
  coverPhotoUrl: r.coverPhoto ?? null,
  archivedAt: r.archivedAt,
})

const branchBody = (input: BranchInput) => ({
  name: input.name,
  address: input.address,
  cityCode: input.cityId,
})

const roomBody = (country: CountryCode, room: RoomInput) => ({
  name: room.name,
  roomType: room.type,
  description: room.description,
  sharedOnPartnerSites: room.onPartnerSites,
  listedQuantity: room.count,
  maxGuests: room.maxGuests,
  nightlyPrice: room.nightlyPrice,
  // Prices are in the branch country's currency; the service checks it.
  currency: country === 'JP' ? 'JPY' : 'KRW',
  amenities: room.amenities,
  policyId: room.discountPackageId,
})

// The only part of the catalogue module that talks to the backend.
export const catalogueService = {
  // Branches and rooms (#130). Japan and Korea are kept apart, so every request names the country.

  branches: async (country: CountryCode) =>
    (await httpClient.get<CatalogueBranch[]>(urls.catalogue.branches(country))).map((b) =>
      toBranch(country, b),
    ),

  createBranch: async (input: BranchInput) =>
    toBranch(
      input.countryCode,
      await httpClient.post(urls.catalogue.branches(input.countryCode), branchBody(input)),
    ),

  /** A branch can't move to the other country. */
  updateBranch: async (branchId: string, input: BranchInput) =>
    toBranch(
      input.countryCode,
      await httpClient.put(urls.catalogue.branch(input.countryCode, branchId), branchBody(input)),
    ),

  /** Every city of the country, by name. Towns with the same name also show the end of their code. */
  cities: async (country: CountryCode): Promise<City[]> => {
    const markets = await httpClient.get<CatalogueMarket[]>(urls.catalogue.markets(country))
    const times = new Map<string, number>()
    for (const { name } of markets) times.set(name, (times.get(name) ?? 0) + 1)
    return markets.map(({ cityCode, name }) => ({
      id: cityCode,
      name: times.get(name)! > 1 ? `${name} (${cityCode.slice(3)})` : name,
    }))
  },

  /** Every active room of the branch, with its photos. */
  rooms: async (country: CountryCode, branchId: string) =>
    (await httpClient.get<CatalogueRoom[]>(urls.catalogue.rooms(country, branchId))).map(toRoom),

  /** The service refuses (409) while the room has pending bookings (PP-ROOM-S04). */
  archiveRoom: (country: CountryCode, roomId: string) =>
    httpClient.delete<void>(urls.catalogue.room(country, roomId)),

  /** Both countries together, newest first. */
  archivedRooms: async (): Promise<ArchivedRoom[]> =>
    (
      await Promise.all(
        BRANCH_COUNTRIES.map((country) =>
          httpClient.get<CatalogueArchivedRoom[]>(urls.catalogue.archivedRooms(country)),
        ),
      )
    )
      .flat()
      .map(toArchivedRoom)
      .sort((a, b) => Date.parse(b.archivedAt) - Date.parse(a.archivedAt)),

  room: async (country: CountryCode, roomId: string) =>
    toRoom(await httpClient.get(urls.catalogue.room(country, roomId))),

  // The room save takes several requests; each acts for the provider who pressed Save (`asProvider`).
  createRoom: async (
    country: CountryCode,
    branchId: string,
    room: RoomInput,
    asProvider?: string | null,
  ) =>
    toRoom(
      await httpClient.post(urls.catalogue.rooms(country, branchId), roomBody(country, room), {
        asProvider,
      }),
    ),

  updateRoom: async (
    country: CountryCode,
    roomId: string,
    room: RoomInput,
    asProvider?: string | null,
  ) =>
    toRoom(
      await httpClient.put(urls.catalogue.room(country, roomId), roomBody(country, room), {
        asProvider,
      }),
    ),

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

  ratingStatistics,

  /**
   * The ratings of up to 50 providers, by provider ID. The Customer Portal answers this one, so it can be slow or
   * down while the rooms are fine.
   */
  ratings: async (providerIds: string[]): Promise<Record<string, ProviderRatings>> => {
    const found = await ratingStatistics(providerIds)
    return Object.fromEntries(
      found.map(({ providerId, overallRating, overallRatingCount, subcategories = [] }) => {
        const score = (name: string) =>
          subcategories.find(({ category }) => category === name)?.averageScore ?? null
        const ratings: ProviderRatings = {
          overall: overallRating ?? null,
          count: overallRatingCount,
          service: score('SERVICE'),
          friendliness: score('FRIENDLINESS'),
          room: score('ROOM'),
        }
        return [providerId, ratings]
      }),
    )
  },

  /** Guests' comments, a page of reviews at a time. Only the provider they are about may read them. */
  comments: async (providerId: string, cursor: string | null): Promise<Page<RatingComment>> => {
    const page = await httpClient.get<CatalogueComments>(urls.search.comments(providerId), {
      query: { cursor },
    })
    return {
      items: page.items.flatMap(({ comment, createdAt }) =>
        comment ? [{ text: comment, createdAt }] : [],
      ),
      nextCursor: page.nextCursor ?? null,
    }
  },

  // Room photos: sample backend only until #131 connects them to the catalogue service.
  uploadPhotos: (branchId: string, roomId: string, files: File[], asProvider?: string | null) => {
    const form = new FormData()
    files.forEach((file) => form.append('photos', file))
    return httpClient.post<RoomPhoto[]>(urls.roomPhotos(branchId, roomId), form, { asProvider })
  },

  /** The photos to keep, in order, with their descriptions; the rest are removed. */
  savePhotoOrder: (
    branchId: string,
    roomId: string,
    photos: { id: string; description: string }[],
    asProvider?: string | null,
  ) => httpClient.put<RoomPhoto[]>(urls.roomPhotos(branchId, roomId), { photos }, { asProvider }),
}

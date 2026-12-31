import type { CountryCode } from '@/shared/config/countries'
import { BRANCH_COUNTRIES, urls } from '@/shared/config/urls'
import { httpClient, type Page } from '@/shared/http/httpClient'

export type BookingTab = 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'ARCHIVED'
export type BookingStatus = 'PENDING' | 'CONFIRMED' | 'CANCELLED'
export type PaymentStatus = 'HELD' | 'RELEASED' | 'REFUNDED' | 'REFUND_PENDING' | 'FAILED'

export interface BookingEvent {
  at: string
  text: string
}

/** The service leaves out what a booking doesn't have (yet), such as a discount. */
export interface Booking {
  /** booking_id: opaque, up to 64 characters (contract PpId). */
  id: string
  guestName: string
  /** Missing or empty for guests of the Customer Portal, which sends no email or phone number. */
  guestEmail?: string | null
  premiumMember: boolean
  branchId: string
  branchName: string
  countryCode?: CountryCode | null
  roomName: string
  /** Cover photo of the room (the first photo in Catalogue), if it has one. */
  roomPhotoUrl?: string | null
  roomCount: number
  checkIn: string
  checkOut: string
  adults: number
  children: number
  status: BookingStatus
  /** Who cancelled, when status is CANCELLED. */
  cancelledBy?: 'PROVIDER' | 'CUSTOMER' | null
  /** When the booking was approved or cancelled. */
  decidedAt?: string | null
  archived: boolean
  paymentStatus: PaymentStatus
  /** Why a refund failed, when paymentStatus is FAILED: a code of the payment provider, such as EXPIRED_CARD. */
  refundFailureReason?: string | null
  refundAmount?: number | null
  refundUpdatedAt?: string | null
  nightlyPrice: number
  /** Premium discount applied to the stay, if any. */
  discount?: { name: string; amount: number } | null
  totalPrice: number
  currency: string
  createdAt: string
  history: BookingEvent[]
}

export interface BookingListFilter {
  tab: BookingTab
  /** Guest name or any part of the booking ID. */
  search: string
  branchId: string | null
  country?: CountryCode
  from?: string
  to?: string
  sort?: BookingSort
}

export type BookingSort = 'requested-asc' | 'requested-desc' | 'check-in-asc' | 'check-in-desc'

export type BookingCounts = Record<BookingTab, number>

export interface BranchOption {
  id: string
  name: string
  countryCode?: CountryCode
}

// The only part of the bookings module that talks to the backend.
export const bookingService = {
  // Pending is sorted newest first by the backend (PP-ROOM-M02).
  list: (
    { tab, search, branchId, country, from, to, sort }: BookingListFilter,
    cursor: string | null,
  ) =>
    httpClient.get<Page<Booking>>(urls.bookings.list, {
      query: {
        tab,
        q: search.replace(/(?:…|\.\.\.)$/, ''),
        branchId,
        cursor,
        country,
        from,
        to,
        sort,
      },
    }),

  counts: (branchId: string | null, country?: CountryCode) =>
    httpClient.get<BookingCounts>(urls.bookings.counts, { query: { branchId, country } }),

  /** The branches of both countries; the catalogue service keeps them apart. */
  branches: async (): Promise<BranchOption[]> => {
    const found = await Promise.all(
      BRANCH_COUNTRIES.map(async (countryCode) =>
        (
          await httpClient.get<{ branchId: string; name: string }[]>(
            urls.catalogue.branches(countryCode),
          )
        ).map((branch) => ({ id: branch.branchId, name: branch.name, countryCode })),
      ),
    )
    return found.flat()
  },

  get: (id: string) => httpClient.get<Booking>(urls.bookings.one(id)),

  approve: (id: string) => httpClient.post<Booking>(urls.bookings.approval(id)),

  cancel: (id: string, reason?: string) =>
    httpClient.post<Booking>(urls.bookings.cancellation(id), { reason }),

  archive: (id: string) => httpClient.post<Booking>(urls.bookings.archive(id)),
}

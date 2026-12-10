import { urls } from '@/shared/config/urls'
import { httpClient, type Page } from '@/shared/http/httpClient'

export type BookingTab = 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'ARCHIVED'
export type BookingStatus = 'PENDING' | 'CONFIRMED' | 'CANCELLED'
export type PaymentStatus = 'HELD' | 'RELEASED' | 'REFUNDED' | 'FAILED'

export interface Booking {
  id: string
  guestName: string
  branchName: string
  roomName: string
  roomCount: number
  checkIn: string
  checkOut: string
  status: BookingStatus
  archived: boolean
  paymentStatus: PaymentStatus
  totalPrice: number
  currency: string
  createdAt: string
}

// The only part of the bookings module that talks to the backend.
export const bookingService = {
  // Pending is sorted newest first by the backend (PP-ROOM-M02).
  list: (tab: BookingTab, cursor: string | null) =>
    httpClient.get<Page<Booking>>(urls.bookings.list, { query: { tab, cursor } }),

  get: (id: string) => httpClient.get<Booking>(urls.bookings.one(id)),

  approve: (id: string) => httpClient.post<Booking>(urls.bookings.approval(id)),

  cancel: (id: string, reason?: string) =>
    httpClient.post<Booking>(urls.bookings.cancellation(id), { reason }),

  archive: (id: string) => httpClient.post<Booking>(urls.bookings.archive(id)),
}

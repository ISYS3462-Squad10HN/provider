// Every backend path the frontend uses. Paths follow the gateway routes; change them here only.
export const API_BASE = import.meta.env.VITE_API_BASE ?? '/api'

export const urls = {
  auth: {
    login: '/auth/login',
    refresh: '/auth/refresh',
    logout: '/auth/logout',
    register: '/auth/registration',
    activation: '/auth/activation',
    countries: '/auth/countries',
    google: '/auth/oauth2/google',
  },
  profile: {
    me: '/providers/me',
    logo: '/providers/me/logo',
  },
  bookings: {
    list: '/bookings',
    counts: '/bookings/counts',
    one: (id: string) => `/bookings/${encodeURIComponent(id)}`,
    approval: (id: string) => `/bookings/${encodeURIComponent(id)}/approval`,
    cancellation: (id: string) => `/bookings/${encodeURIComponent(id)}/cancellation`,
    archive: (id: string) => `/bookings/${encodeURIComponent(id)}/archive`,
  },
  branches: {
    list: '/branches',
    one: (branchId: string) => `/branches/${encodeURIComponent(branchId)}`,
    rooms: (branchId: string) => `/branches/${encodeURIComponent(branchId)}/rooms`,
    roomArchive: (branchId: string, roomId: string) =>
      `/branches/${encodeURIComponent(branchId)}/rooms/${encodeURIComponent(roomId)}/archive`,
    room: (branchId: string, roomId: string) =>
      `/branches/${encodeURIComponent(branchId)}/rooms/${encodeURIComponent(roomId)}`,
    roomPhotos: (branchId: string, roomId: string) =>
      `/branches/${encodeURIComponent(branchId)}/rooms/${encodeURIComponent(roomId)}/photos`,
  },
  rooms: {
    archived: '/rooms/archived',
  },
  cities: '/cities',
  discounts: {
    packages: '/discount-packages',
    one: (packageId: string) => `/discount-packages/${encodeURIComponent(packageId)}`,
    end: (packageId: string) => `/discount-packages/${encodeURIComponent(packageId)}/end`,
    rooms: '/discount-packages/rooms',
  },
  subscription: {
    partnerNetwork: '/subscriptions/partner-network',
    payments: '/subscriptions/partner-network/payments',
    checkout: '/subscriptions/partner-network/checkout',
    checkoutResult: (sessionId: string) =>
      `/subscriptions/checkouts/${encodeURIComponent(sessionId)}`,
  },
} as const

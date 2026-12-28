// Every backend path the frontend uses. Paths follow the gateway routes; change them here only.
export const API_BASE = import.meta.env.VITE_API_BASE ?? '/api'

// Google sign-in starts at the account service's own address (Spring's OAuth2 login), outside /api. The browser
// goes there as a page, not a fetch; the service sends it back to /auth/callback?ticket=… (PR #89).
export const GOOGLE_SIGN_IN_URL =
  import.meta.env.VITE_GOOGLE_SIGN_IN_URL ?? '/oauth2/authorization/google'

export const BRANCH_COUNTRIES = ['JP', 'KR'] as const

export const urls = {
  catalogue: {
    markets: (country: string) => `/catalogue/${country}/markets`,
    branches: (country: string) => `/catalogue/${country}/branches`,
    branch: (country: string, branchId: string) =>
      `/catalogue/${country}/branches/${encodeURIComponent(branchId)}`,
    rooms: (country: string, branchId: string) =>
      `/catalogue/${country}/branches/${encodeURIComponent(branchId)}/rooms`,
    room: (country: string, roomId: string) =>
      `/catalogue/${country}/rooms/${encodeURIComponent(roomId)}`,
    archivedRooms: (country: string) => `/catalogue/${country}/rooms/archived`,
    // Premium discount packages are "policies" there.
    policies: (country: string) => `/catalogue/${country}/policies`,
    policy: (country: string, policyId: string) =>
      `/catalogue/${country}/policies/${encodeURIComponent(policyId)}`,
    policyRooms: (country: string, policyId: string) =>
      `/catalogue/${country}/policies/${encodeURIComponent(policyId)}/rooms`,
  },
  auth: {
    login: '/auth/login',
    refresh: '/auth/refresh',
    logout: '/auth/logout',
    register: '/auth/registration',
    // Country of residence list (PP-REG-S04); the account service serves it (PR #89).
    countries: '/auth/countries',
    // Google sign-in: the service sends the browser back to /auth/callback?ticket=…, the page swaps the ticket.
    ssoExchange: '/auth/sso/exchange',
    ssoRegister: '/auth/sso/register',
  },
  profile: {
    me: '/providers/me',
    logo: '/providers/me/logo',
    // Moves the account to the shard for the new country (PP-PROFILE-U02).
    country: '/providers/me/country',
    password: '/providers/me/password',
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
  // Room search for providers (W-12, W-13); the catalogue service answers it (#138, paths guessed until agreed).
  search: {
    rooms: '/search/rooms',
    provider: (providerId: string) => `/search/providers/${encodeURIComponent(providerId)}`,
  },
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

// Every backend path the frontend uses. Paths follow the gateway routes; change them here only.
export const API_BASE = import.meta.env.VITE_API_BASE ?? '/api'

export const urls = {
  auth: {
    login: '/auth/login',
    refresh: '/auth/refresh',
    logout: '/auth/logout',
    register: '/auth/registration',
    google: '/auth/oauth2/google',
  },
  profile: {
    me: '/providers/me',
    logo: '/providers/me/logo',
  },
  bookings: {
    list: '/bookings',
    one: (id: string) => `/bookings/${encodeURIComponent(id)}`,
    approval: (id: string) => `/bookings/${encodeURIComponent(id)}/approval`,
    cancellation: (id: string) => `/bookings/${encodeURIComponent(id)}/cancellation`,
    archive: (id: string) => `/bookings/${encodeURIComponent(id)}/archive`,
  },
} as const

import { urls } from '@/shared/config/urls'
import { httpClient } from '@/shared/http/httpClient'

/** The four provider categories (SRS §2.3, PP-ROOM-S06); customers filter by it. */
export type ProviderCategory = 'RESORT' | 'HOTEL' | 'MOTEL_HOSTEL' | 'HOMESTAY'

/** LOCAL signs in with email or phone and a password; SSO through Google only (PP-REG-U02). */
export type AuthMethod = 'LOCAL' | 'SSO'

/** The signed-in provider, as the account service answers (`GET /providers/me`). */
export interface Profile {
  id: string
  companyName: string
  /** Not asked at sign-up, so empty until the provider chooses one. */
  category: ProviderCategory | null
  /** Can't be changed; the service refuses an update that has it. */
  email: string
  /** With the calling code, digits only: "+819012345678". */
  phone: string
  address: string
  /** Country of residence, ISO 3166 code; also the account's shard key (PP-REG-U03). */
  countryCode: string
  /** The resized display image (PP-PROFILE-M01); null when none. */
  logoUrl: string | null
  authMethod: AuthMethod
}

/** The account service leaves empty fields out of its answer instead of sending null. */
type ProfileAnswer = Omit<Profile, 'category' | 'logoUrl'> &
  Partial<Pick<Profile, 'category' | 'logoUrl'>>

const toProfile = (answer: ProfileAnswer): Profile => ({
  ...answer,
  category: answer.category ?? null,
  logoUrl: answer.logoUrl ?? null,
})

export type ProfileUpdate = Pick<Profile, 'companyName' | 'category' | 'phone' | 'address'>

export interface Country {
  code: string
  name: string
}

export const profileService = {
  get: async () => toProfile(await httpClient.get(urls.profile.me)),

  // Writes take the provider who started them (`asProvider`): they are not sent once that provider is gone.

  /** Saves in the account's own shard and returns the saved account (PP-PROFILE-U01). */
  update: async (update: ProfileUpdate, asProvider: string | null) =>
    toProfile(await httpClient.put(urls.profile.me, update, { asProvider })),

  /** The backend resizes and compresses it (PP-PROFILE-M01) and answers with the new profile. */
  uploadLogo: async (file: File, asProvider: string | null) => {
    const form = new FormData()
    form.append('file', file)
    return toProfile(await httpClient.post(urls.profile.logo, form, { asProvider }))
  },

  /** Answers without a body. */
  removeLogo: (asProvider: string | null) =>
    httpClient.delete<void>(urls.profile.logo, { asProvider }),

  /**
   * Moves the whole account to the shard for the new country (PP-PROFILE-U02), at most once every two months.
   * Asking again for the country it is already in changes nothing.
   */
  changeCountry: async (countryCode: string, asProvider: string | null) =>
    toProfile(await httpClient.put(urls.profile.country, { countryCode }, { asProvider })),

  /** Local accounts only; Google accounts have no password. */
  changePassword: (currentPassword: string, newPassword: string, asProvider: string | null) =>
    httpClient.post<void>(urls.profile.password, { currentPassword, newPassword }, { asProvider }),

  countries: () => httpClient.get<Country[]>(urls.auth.countries),
}

import { urls } from '@/shared/config/urls'
import { httpClient } from '@/shared/http/httpClient'

/** The four provider categories (SRS §2.3, PP-ROOM-S06); customers filter by it. */
export type ProviderCategory = 'RESORT' | 'HOTEL' | 'MOTEL_HOSTEL' | 'HOMESTAY'

/** LOCAL signs in with email or phone and a password; GOOGLE through Google only (PP-REG-U02). */
export type AuthMethod = 'LOCAL' | 'GOOGLE'

/** PROVIDER_ACCOUNT + PROVIDER_PROFILE as the profile page sees them (ERD). */
export interface Profile {
  id: string
  companyName: string
  /** Not asked at sign-up, so empty until the provider chooses one. */
  category: ProviderCategory | null
  email: string
  /** "+81" */
  dialCode: string
  /** Digits only, without the calling code. */
  phoneNumber: string
  address: string
  /** Country of residence, ISO 3166 code; also the account's shard key (PP-REG-U03). */
  countryCode: string
  /** The resized display image (PP-PROFILE-M01); null when none. */
  logoUrl: string | null
  authMethod: AuthMethod
}

export type ProfileUpdate = Pick<
  Profile,
  'companyName' | 'category' | 'email' | 'dialCode' | 'phoneNumber' | 'address'
>

export interface Country {
  code: string
  name: string
}

export const profileService = {
  get: () => httpClient.get<Profile>(urls.profile.me),

  // Writes take the provider who started them (`asProvider`): they are not sent once that provider is gone.

  /** Saves in the account's own shard and returns the saved account (PP-PROFILE-U01). */
  update: (update: ProfileUpdate, asProvider: string | null) =>
    httpClient.put<Profile>(urls.profile.me, update, { asProvider }),

  /** The backend resizes and compresses it (PP-PROFILE-M01) and answers with the new profile. */
  uploadLogo: (file: File, asProvider: string | null) => {
    const form = new FormData()
    form.append('logo', file)
    return httpClient.post<Profile>(urls.profile.logo, form, { asProvider })
  },

  removeLogo: (asProvider: string | null) =>
    httpClient.delete<Profile>(urls.profile.logo, { asProvider }),

  /** Moves the whole account to the shard for the new country when it changes (PP-PROFILE-U02). */
  changeCountry: (countryCode: string, asProvider: string | null) =>
    httpClient.post<Profile>(urls.profile.country, { countryCode }, { asProvider }),

  /** Local accounts only; Google accounts have no password. */
  changePassword: (currentPassword: string, newPassword: string, asProvider: string | null) =>
    httpClient.post<void>(urls.profile.password, { currentPassword, newPassword }, { asProvider }),

  countries: () => httpClient.get<Country[]>(urls.auth.countries),
}

import { BRANCH_COUNTRIES } from './urls'

/** The squad's sub-region: branches can only be in these two countries (PP-ROOM-S01). */
export type CountryCode = (typeof BRANCH_COUNTRIES)[number]

/** Prices follow the country. */
export const countries: { code: CountryCode; name: string; currency: string }[] = [
  { code: 'JP', name: 'Japan', currency: 'JPY' },
  { code: 'KR', name: 'South Korea', currency: 'KRW' },
]

export const countryName = (code: CountryCode) =>
  countries.find((country) => country.code === code)?.name ?? code

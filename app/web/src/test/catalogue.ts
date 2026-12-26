// Branches and rooms as the catalogue service sends them (services/provider-property, `Catalogue.java`): empty
// fields are left out, not sent as null.
import type { CatalogueRoom } from '@/modules/catalogue/services/catalogueService'
import type { Policy } from '@/modules/discounts/services/discountService'

export const kyotoBranch = {
  branchId: 'br-1',
  name: 'Kyoto Gion',
  address: '12 Gion',
  cityCode: 'JP-KYO',
  currency: 'JPY',
}

export const gardenDouble = {
  roomId: 'rm-1',
  branchId: 'br-1',
  name: 'Garden double',
  roomType: 'DOUBLE_BED',
  sharedOnPartnerSites: true,
  listedQuantity: 2,
  maxGuests: 2,
  nightlyPrice: 12000,
  currency: 'JPY',
  amenities: ['FREE_WIFI'],
  images: [] as { imageId: string; url: string; caption?: string }[],
} as CatalogueRoom

export const market = (cityCode: string, name: string) => ({
  countryCode: cityCode.slice(0, 2),
  cityCode,
  name,
  timeZone: 'Asia/Tokyo',
})

/** One branch in Japan and none in Korea, with a few cities. */
export const oneBranch = {
  'GET /catalogue/JP/branches': [kyotoBranch] as unknown,
  'GET /catalogue/KR/branches': [] as unknown,
  'GET /catalogue/JP/markets': [market('JP-KYO', 'Kyoto'), market('JP-OSA', 'Osaka')],
  'GET /catalogue/KR/markets': [market('KR-SEL', 'Seoul')],
}

export const winterPolicy = {
  policyId: 'pk-1',
  packageName: 'Winter 10%',
  discountPercentage: 10,
  active: true,
  createdAt: '2026-12-01T03:00:00Z',
} as Policy

/** The discount packages the room screens name. */
export const onePolicy = {
  'GET /catalogue/JP/policies': [winterPolicy] as unknown,
  'GET /catalogue/KR/policies': [] as unknown,
}

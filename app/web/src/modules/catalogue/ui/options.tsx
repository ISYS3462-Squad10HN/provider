import type { Option } from '@/headless/MultiSelect'
import type { Amenity, CountryCode, ProviderCategory, RoomType } from '../services/catalogueService'
import { AmenityIcon as Icon } from './AmenityIcon'

/**
 * The room types offered for a new choice, shown as the bed, which is what it describes. Single and twin are
 * separate (see RoomType).
 */
export const bedTypes: Option<RoomType>[] = [
  { value: 'SINGLE_BED', label: 'Single bed' },
  { value: 'TWIN_BED', label: 'Twin beds' },
  { value: 'DOUBLE_BED', label: 'Double bed' },
  { value: 'BUNK_BED', label: 'Bunk beds' },
]

/** The SRS's 4 amenities (PP-ROOM-S06). The data model's other 3 wait for CP to agree (DESIGN.md q12). */
export const amenities: Option<Amenity>[] = [
  {
    value: 'FREE_WIFI',
    label: 'Free Wi-Fi',
    icon: (
      <Icon>
        <path d="M2.5 9a14 14 0 0 1 19 0M5.5 12.5a9.5 9.5 0 0 1 13 0M8.5 16a5 5 0 0 1 7 0" />
        <circle cx="12" cy="19.5" r="0.6" fill="currentColor" />
      </Icon>
    ),
  },
  {
    value: 'KITCHEN',
    label: 'Kitchen',
    icon: (
      <Icon>
        <path d="M4 11h16v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM2 11h20M9 7.5V5M15 7.5V5M12 7.5V4" />
      </Icon>
    ),
  },
  {
    value: 'WASHING_MACHINE',
    label: 'Washing machine',
    icon: (
      <Icon>
        <rect x="4" y="3" width="16" height="18" rx="2" />
        <circle cx="12" cy="13" r="4.5" />
        <path d="M7.5 6.5h.01M10 6.5h.01" />
      </Icon>
    ),
  },
  {
    value: 'PETS_ALLOWED',
    label: 'Pets allowed',
    icon: (
      <Icon>
        <circle cx="7" cy="9" r="1.7" />
        <circle cx="10.5" cy="5.5" r="1.7" />
        <circle cx="14.5" cy="5.5" r="1.7" />
        <circle cx="18" cy="9" r="1.7" />
        <path d="M12 11c-3 0-5.5 4.5-5.5 6.5 0 1.5 1.2 2.5 2.8 2.5 1 0 1.7-.5 2.7-.5s1.7.5 2.7.5c1.6 0 2.8-1 2.8-2.5 0-2-2.5-6.5-5.5-6.5Z" />
      </Icon>
    ),
  },
]

/** Branches can only be in the squad's sub-region (PP-ROOM-S01); prices follow the country. */
export const countries: { code: CountryCode; name: string; currency: string }[] = [
  { code: 'JP', name: 'Japan', currency: 'JPY' },
  { code: 'KR', name: 'South Korea', currency: 'KRW' },
]

/** The SRS's four provider categories (§2.3), as W-12 filters by them. */
export const categories: Option<ProviderCategory>[] = [
  { value: 'RESORT', label: 'Resort' },
  { value: 'HOTEL', label: 'Hotel' },
  { value: 'MOTEL_HOSTEL', label: 'Motel/Hostel' },
  { value: 'HOMESTAY', label: 'Homestay' },
]

const labelOf = <V extends string>(options: Option<V>[], value: V) =>
  options.find((option) => option.value === value)?.label ?? value

export const categoryLabel = (value: ProviderCategory) => labelOf(categories, value)
/** The contract's combined type, kept on rooms saved before single and twin were split; never offered new. */
export const legacyBedType: Option<RoomType> = {
  value: 'SINGLE_TWIN_BED',
  label: 'Single or twin beds',
}
export const bedTypeLabel = (value: RoomType) => labelOf([...bedTypes, legacyBedType], value)
export const amenityLabel = (value: Amenity) => labelOf(amenities, value)
export const countryName = (code: CountryCode) =>
  countries.find((country) => country.code === code)?.name ?? code

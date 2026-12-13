// Field rules for the Profile form (W-09). Pure functions, so they are unit-tested.
import { validateEmail, validatePhone } from '@/modules/auth'
import type { ProviderCategory } from '../services/profileService'

export const COMPANY_MAX = 200
export const ADDRESS_MAX = 200

/** SRS §2.3 names the four categories; customers filter by them. */
export const categories: { value: ProviderCategory; label: string }[] = [
  { value: 'RESORT', label: 'Resort' },
  { value: 'HOTEL', label: 'Hotel' },
  { value: 'MOTEL_HOSTEL', label: 'Motel/Hostel' },
  { value: 'HOMESTAY', label: 'Homestay' },
]

export type ProfileFieldErrors = Partial<
  Record<'companyName' | 'category' | 'email' | 'phoneNumber' | 'address', string>
>

export function validateProfile(
  f: {
    companyName: string
    category: string
    email: string
    dialCode: string
    phoneNumber: string
    address: string
  },
  /** Google accounts can't change their email, so it isn't checked. */
  emailEditable: boolean,
): ProfileFieldErrors {
  const errors: ProfileFieldErrors = {}
  const company = f.companyName.trim()
  if (!company) errors.companyName = 'Enter your company name.'
  else if (company.length > COMPANY_MAX)
    errors.companyName = `Use ${COMPANY_MAX} characters or fewer.`
  if (!f.category) errors.category = 'Choose a category.'
  if (emailEditable) {
    const email = validateEmail(f.email)
    if (email) errors.email = email
  }
  const phone = validatePhone(f.dialCode, f.phoneNumber)
  if (phone) errors.phoneNumber = phone
  const address = f.address.trim()
  if (!address) errors.address = 'Enter your address.'
  else if (address.length > ADDRESS_MAX) errors.address = `Use ${ADDRESS_MAX} characters or fewer.`
  return errors
}

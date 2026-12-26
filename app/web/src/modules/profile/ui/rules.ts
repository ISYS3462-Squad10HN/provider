// Field rules for the Profile form (W-09). Pure functions, so they are unit-tested.
import { validatePhone } from '@/modules/auth'
import { fieldErrors, HttpError } from '@/shared/http/httpClient'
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
  Record<'companyName' | 'category' | 'phoneNumber' | 'address' | 'countryCode', string>
>

/**
 * The service's field errors as this form shows them. It names the phone `phone` and says only "Already in use" or
 * "Invalid value", so the words are ours. Empty when it names no field of this form: then the message is shown.
 */
export function serverFieldErrors(error: unknown): ProfileFieldErrors {
  const found = fieldErrors(error)
  const taken = error instanceof HttpError && error.status === 409
  const errors: ProfileFieldErrors = {}
  if (found.companyName) errors.companyName = 'This company name can’t be used. Check it.'
  if (found.category) errors.category = 'Choose a category.'
  if (found.phone)
    errors.phoneNumber = taken
      ? 'Another account already uses this phone number.'
      : 'This phone number can’t be used. Check it.'
  if (found.address) errors.address = 'This address can’t be used. Check it.'
  return errors
}

export function validateProfile(f: {
  companyName: string
  category: string
  dialCode: string
  phoneNumber: string
  address: string
}): ProfileFieldErrors {
  const errors: ProfileFieldErrors = {}
  const company = f.companyName.trim()
  if (!company) errors.companyName = 'Enter your company name.'
  else if (company.length > COMPANY_MAX)
    errors.companyName = `Use ${COMPANY_MAX} characters or fewer.`
  if (!f.category) errors.category = 'Choose a category.'
  const phone = validatePhone(f.dialCode, f.phoneNumber)
  if (phone) errors.phoneNumber = phone
  const address = f.address.trim()
  if (!address) errors.address = 'Enter your address.'
  else if (address.length > ADDRESS_MAX) errors.address = `Use ${ADDRESS_MAX} characters or fewer.`
  return errors
}

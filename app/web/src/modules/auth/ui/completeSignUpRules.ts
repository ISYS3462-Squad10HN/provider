// F-05 field rules. Pure functions, so they are unit-tested.
import { phoneDigits, validateEmail, validatePhone } from './rules'

// Same limits as Profile (W-09), so what is typed here can be edited there later.
export const COMPANY_MAX = 200
export const ADDRESS_MAX = 200

export type Field = 'email' | 'companyName' | 'countryCode' | 'address' | 'phoneNumber'
export type Errors = Partial<Record<Field, string>>

export interface Values {
  email: string
  companyName: string
  countryCode: string
  address: string
  dialCode: string
  phoneNumber: string
}

export function check(values: Values, askEmail: boolean): Errors {
  const errors: Errors = {}
  if (askEmail) {
    const email = validateEmail(values.email)
    if (email) errors.email = email
  }
  if (!values.companyName.trim()) errors.companyName = 'Enter your company name.'
  else if (values.companyName.trim().length > COMPANY_MAX)
    errors.companyName = `Use ${COMPANY_MAX} characters or fewer.`
  if (!values.countryCode) errors.countryCode = 'Choose your country of residence.'
  if (!values.address.trim()) errors.address = 'Enter your business address.'
  else if (values.address.trim().length > ADDRESS_MAX)
    errors.address = `Use ${ADDRESS_MAX} characters or fewer.`
  const phone = validatePhone(values.dialCode, values.phoneNumber)
  if (phone) errors.phoneNumber = phone
  return errors
}

/** "+81" and "090 1234 5678" → "+819012345678": the leading 0 is dialled only inside the country. */
export const toE164 = (dialCode: string, number: string) =>
  `${dialCode}${phoneDigits(number).replace(/^0/, '')}`

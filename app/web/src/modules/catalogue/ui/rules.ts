// Field rules for the catalogue forms (room form W-05, branch dialog D-07). Pure functions, so they are unit-tested.
import { fieldErrors, HttpError } from '@/shared/http/httpClient'

export const NAME_MAX = 100
export const DESCRIPTION_MAX = 1000
export const ADDRESS_MAX = 200

export type RoomFieldErrors = Partial<
  Record<'name' | 'description' | 'count' | 'guests' | 'price' | 'package', string>
>
export type BranchFieldErrors = Partial<Record<'name' | 'city' | 'address', string>>

/** What the service refused, under the field it is about. Empty when it isn't about one: then a message is shown. */
export function refusedRoomFields(error: unknown): RoomFieldErrors {
  const found = fieldErrors(error)
  const errors: RoomFieldErrors = {}
  if (found.name) errors.name = 'This name can’t be used. Check it.'
  if (found.description) errors.description = 'This description can’t be used. Check it.'
  if (found.listedQuantity) errors.count = 'This number can’t be used. Check it.'
  if (found.maxGuests) errors.guests = 'This number can’t be used. Check it.'
  if (found.nightlyPrice) errors.price = 'This price can’t be used. Check it.'
  if (found.policyId) errors.package = 'This package can’t be used. Choose another one.'
  // The service's two conflicts come without a field name.
  if (error instanceof HttpError && error.status === 409) {
    if (/policy|package/i.test(error.message))
      errors.package = 'This package has ended. Choose another one, or no discount.'
    else if (/quantity/i.test(error.message))
      errors.count = 'On some coming days more rooms than this are open for booking.'
  }
  return errors
}

export function refusedBranchFields(error: unknown): BranchFieldErrors {
  const found = fieldErrors(error)
  const errors: BranchFieldErrors = {}
  if (found.name) errors.name = 'This name can’t be used. Check it.'
  if (found.cityCode) errors.city = 'This city can’t be used. Choose another one.'
  if (found.address) errors.address = 'This address can’t be used. Check it.'
  return errors
}

/** "16,000" and "16 000" count as 16000. */
export const digits = (value: string) => value.replace(/[\s,]/g, '')

const wholeNumber = (value: string) => /^\d+$/.test(digits(value)) && Number(digits(value)) >= 1

export function validateRoom(f: {
  name: string
  description: string
  count: string
  guests: string
  price: string
}): RoomFieldErrors {
  const errors: RoomFieldErrors = {}
  if (!f.name.trim()) errors.name = 'Enter a room name.'
  else if (f.name.trim().length > NAME_MAX) errors.name = `Use ${NAME_MAX} characters or fewer.`
  if (f.description.length > DESCRIPTION_MAX)
    errors.description = `Use ${DESCRIPTION_MAX} characters or fewer.`
  if (!wholeNumber(f.count)) errors.count = 'Enter a whole number, 1 or more.'
  if (!wholeNumber(f.guests)) errors.guests = 'Enter a whole number, 1 or more.'
  if (!wholeNumber(f.price)) errors.price = 'Enter a whole number, without the currency sign.'
  return errors
}

export function validateBranch(name: string, cityId: string, address: string): BranchFieldErrors {
  const found: BranchFieldErrors = {}
  if (!name.trim()) found.name = 'Enter the branch name.'
  else if (name.trim().length > NAME_MAX) found.name = `Use ${NAME_MAX} characters or fewer.`
  if (!cityId) found.city = 'Choose the city.'
  if (!address.trim()) found.address = 'Enter the street address.'
  else if (address.trim().length > ADDRESS_MAX)
    found.address = `Use ${ADDRESS_MAX} characters or fewer.`
  return found
}

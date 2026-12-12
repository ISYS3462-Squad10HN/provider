// Field rules for the catalogue forms (room form W-05, branch dialog D-07). Pure functions, so they are unit-tested.

export const NAME_MAX = 100
export const DESCRIPTION_MAX = 1000
export const ADDRESS_MAX = 200

export type RoomFieldErrors = Partial<
  Record<'name' | 'description' | 'count' | 'guests' | 'price', string>
>
export type BranchFieldErrors = Partial<Record<'name' | 'city' | 'address', string>>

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

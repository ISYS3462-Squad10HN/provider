// Field rules for the package form (W-07). Pure functions, so they are unit-tested.

export const PACKAGE_NAME_MAX = 100

export type PackageFieldErrors = Partial<Record<'name' | 'percentage', string>>

/** "15", " 15 " and "15%" all mean 15; anything else is NaN. */
export function parsePercentage(value: string) {
  const text = value.trim().replace(/%$/, '').trim()
  return /^\d+$/.test(text) ? Number(text) : NaN
}

/** Name required; discount a whole number from 1 to 100 (contract DiscountPolicy: more than 0, up to 100). */
export function validatePackage(name: string, percentage: string): PackageFieldErrors {
  const errors: PackageFieldErrors = {}
  if (!name.trim()) errors.name = 'Enter a package name.'
  else if (name.trim().length > PACKAGE_NAME_MAX)
    errors.name = `Use ${PACKAGE_NAME_MAX} characters or fewer.`
  const pct = parsePercentage(percentage)
  if (!percentage.trim()) errors.percentage = 'Enter the discount, for example 10.'
  else if (Number.isNaN(pct) || pct < 1 || pct > 100)
    errors.percentage = 'Enter a whole number from 1 to 100.'
  return errors
}

/** The Premium price of one night, rounded to whole yen or won like the booking total. */
export const discounted = (price: number, percentage: number) =>
  Math.round((price * (100 - percentage)) / 100)

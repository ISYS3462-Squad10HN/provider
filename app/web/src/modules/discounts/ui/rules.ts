// Field rules for the package form (W-07). Pure functions, so they are unit-tested.
import { fieldErrors, HttpError } from '@/shared/http/httpClient'

export const PACKAGE_NAME_MAX = 100

/** What the service refused, under the field it is about. Empty when it isn't about one: then a message is shown. */
export function refusedPackageFields(error: unknown): PackageFieldErrors {
  const found = fieldErrors(error)
  const errors: PackageFieldErrors = {}
  if (found.packageName)
    errors.name =
      error instanceof HttpError && error.status === 409
        ? 'You already have a package with this name in this country. Use another name.'
        : 'This name can’t be used. Check it.'
  if (found.discountPercentage) errors.percentage = 'This discount can’t be used. Check it.'
  return errors
}

export type PackageFieldErrors = Partial<Record<'name' | 'percentage', string>>

/** "15", " 15 " and "15%" all mean 15; anything else is NaN. */
export function parsePercentage(value: string) {
  const text = value.trim().replace(/%$/, '').trim()
  return /^\d+$/.test(text) ? Number(text) : NaN
}

/**
 * Name required; discount a whole number from 1 to 100 (contract DiscountPolicy: more than 0, up to 100). A package
 * may already have another discount the service allows, such as 12.5: `stored` stays valid while it isn't changed.
 */
export function validatePackage(
  name: string,
  percentage: string,
  stored?: number,
): PackageFieldErrors {
  const errors: PackageFieldErrors = {}
  if (!name.trim()) errors.name = 'Enter a package name.'
  else if (name.trim().length > PACKAGE_NAME_MAX)
    errors.name = `Use ${PACKAGE_NAME_MAX} characters or fewer.`
  if (stored !== undefined && percentage === String(stored)) return errors
  const pct = parsePercentage(percentage)
  if (!percentage.trim()) errors.percentage = 'Enter the discount, for example 10.'
  else if (Number.isNaN(pct) || pct < 1 || pct > 100)
    errors.percentage = 'Enter a whole number from 1 to 100.'
  return errors
}

/** The Premium price of one night, rounded to whole yen or won like the booking total. */
export const discounted = (price: number, percentage: number) =>
  Math.round((price * (100 - percentage)) / 100)

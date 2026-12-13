import { describe, expect, it } from 'vitest'
import { validateProfile } from './rules'

const filled = {
  companyName: 'Sakura Stay Co.',
  category: 'HOTEL',
  email: 'reception@sakurastay.jp',
  dialCode: '+81',
  phoneNumber: '90 1234 5678',
  address: '2-14-7 Namba, Chuo-ku, Osaka 542-0076',
}

describe('validateProfile', () => {
  it('accepts a complete profile', () => {
    expect(validateProfile(filled, true)).toEqual({})
  })

  it('asks for every required field', () => {
    const errors = validateProfile(
      { ...filled, companyName: ' ', category: '', email: '', phoneNumber: '', address: '' },
      true,
    )
    expect(Object.keys(errors).sort()).toEqual([
      'address',
      'category',
      'companyName',
      'email',
      'phoneNumber',
    ])
  })

  it('leaves a Google account’s email alone', () => {
    expect(validateProfile({ ...filled, email: 'sakura.stay@gmail.com' }, false)).toEqual({})
    expect(validateProfile({ ...filled, email: 'sakura.stay@gmail.com' }, true).email).toBeDefined()
  })

  it('keeps company name and address within 200 characters', () => {
    const errors = validateProfile(
      { ...filled, companyName: 'x'.repeat(201), address: 'y'.repeat(201) },
      true,
    )
    expect(errors.companyName).toBe('Use 200 characters or fewer.')
    expect(errors.address).toBe('Use 200 characters or fewer.')
  })
})

import { describe, expect, it } from 'vitest'
import { check, toE164 } from './completeSignUpRules'

const filled = {
  email: '',
  companyName: 'Tanaka Inn',
  countryCode: 'JP',
  address: '1-2-3 Namba, Osaka',
  dialCode: '+81',
  phoneNumber: '90 1234 5678',
}

describe('F-05 rules', () => {
  it('passes a filled form and asks for email only when Google gave none', () => {
    expect(check(filled, false)).toEqual({})
    expect(check(filled, true)).toHaveProperty('email')
    expect(check({ ...filled, email: 'aiko@tanaka.jp' }, true)).toEqual({})
  })

  it('names every missing field', () => {
    const empty = {
      email: '',
      companyName: ' ',
      countryCode: '',
      address: '',
      dialCode: '',
      phoneNumber: '',
    }
    expect(Object.keys(check(empty, false)).sort()).toEqual(
      ['address', 'companyName', 'countryCode', 'phoneNumber'].sort(),
    )
  })

  it('sends the phone in international form without the trunk 0', () => {
    expect(toE164('+81', '090-1234-5678')).toBe('+819012345678')
    expect(toE164('+82', '10 1234 5678')).toBe('+821012345678')
  })
})

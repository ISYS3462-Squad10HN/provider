import { describe, expect, it } from 'vitest'
import {
  callingCodes,
  countryForCode,
  passwordChecks,
  passwordMeetsRules,
  splitPhone,
  toE164,
  validateEmail,
  validatePhone,
} from './rules'

describe('validateEmail (PP-REG-M02)', () => {
  it('accepts letters, numbers, "-" and "_" with a dotted domain', () => {
    expect(validateEmail('reception@sakurastay.jp')).toBeUndefined()
    expect(validateEmail(' front_desk-2@hanok-stay.co.kr ')).toBeUndefined()
  })

  it('rejects other characters, a second @ and a domain without a dot', () => {
    expect(validateEmail('sakura.stay@gmail.com')).toMatch(/only letters, numbers/)
    expect(validateEmail('a@b@c.jp')).toMatch(/only letters, numbers/)
    expect(validateEmail('reception@localhost')).toMatch(/only letters, numbers/)
    expect(validateEmail('')).toBe('Enter an email address.')
  })

  it('keeps the address under 255 characters', () => {
    expect(validateEmail(`${'a'.repeat(250)}@x.jp`)).toBe('Use 254 characters or fewer.')
  })
})

describe('validatePhone (PP-REG-M03)', () => {
  it('accepts a listed calling code and up to 12 digits, spaces allowed', () => {
    expect(validatePhone('+81', '90 1234 5678')).toBeUndefined()
    expect(validatePhone('+82', '10-2345-6789')).toBeUndefined()
  })

  it('rejects an unknown code, letters and 13 or more digits', () => {
    expect(validatePhone('+999', '9012345678')).toBe('Choose a country calling code.')
    expect(validatePhone('+81', '+81 90 1234')).toBe('Use numbers only, without the calling code.')
    expect(validatePhone('+81', '1234567890123')).toBe(
      'Enter 4 to 12 digits after the calling code.',
    )
    expect(validatePhone('+81', '')).toBe('Enter a phone number.')
  })
})

describe('passwordChecks (PP-REG-M01)', () => {
  it('ticks each rule separately', () => {
    expect(passwordChecks('sakura').map((c) => c.met)).toEqual([false, false, false, false])
    expect(passwordChecks('Sakura-2027').map((c) => c.met)).toEqual([true, true, true, true])
  })

  it('needs all four', () => {
    expect(passwordMeetsRules('Sakura2027')).toBe(false)
    expect(passwordMeetsRules('Sakura#2027')).toBe(true)
  })
})

describe('callingCodes', () => {
  it('lists every country, Japan and South Korea first', () => {
    expect(callingCodes.length).toBeGreaterThan(230)
    expect(callingCodes.slice(0, 2).map((c) => c.country)).toEqual(['JP', 'KR'])
    expect(new Set(callingCodes.map((c) => c.country)).size).toBe(callingCodes.length)
  })

  it('shows the code before the name, so a narrow field never cuts it off', () => {
    expect(callingCodes[0].label).toBe('+81 Japan')
    for (const { label, code, name } of callingCodes) expect(label).toBe(`${code} ${name}`)
  })

  it('picks the residence country for a shared code, else the usual one', () => {
    expect(countryForCode('+1', 'CA')).toBe('CA')
    expect(countryForCode('+1', 'JP')).toBe('US')
    expect(countryForCode('+82')).toBe('KR')
    expect(countryForCode('+999')).toBeUndefined()
  })

  it('splits a saved phone number for the phone field', () => {
    expect(splitPhone('+819012345678', 'JP')).toEqual({
      country: 'JP',
      dialCode: '+81',
      number: '9012345678',
    })
    expect(splitPhone('+16045550100', 'CA').country).toBe('CA')
    expect(splitPhone('+85212345678')).toMatchObject({ country: 'HK', number: '12345678' })
    expect(splitPhone('+999123')).toEqual({ country: '', dialCode: '', number: '999123' })
  })

  it('sends the phone in international form without the trunk 0', () => {
    expect(toE164('+81', '090-1234-5678')).toBe('+819012345678')
    expect(toE164('+82', '10 1234 5678')).toBe('+821012345678')
    // In Italy the 0 is part of the number.
    expect(toE164('+39', '06 1234 5678')).toBe('+390612345678')
  })
})

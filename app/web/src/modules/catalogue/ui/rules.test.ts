import { describe, expect, it } from 'vitest'
import { digits, validateBranch, validateRoom } from './rules'

const room = { name: 'Deluxe twin', description: '', count: '10', guests: '2', price: '16,000' }

describe('validateRoom', () => {
  it('accepts a complete room, with commas in the price', () => {
    expect(validateRoom(room)).toEqual({})
  })

  it('asks for a name and whole numbers of 1 or more', () => {
    const errors = validateRoom({ ...room, name: '  ', count: '0', guests: '1.5', price: '¥16000' })
    expect(errors.name).toBe('Enter a room name.')
    expect(errors.count).toBe('Enter a whole number, 1 or more.')
    expect(errors.guests).toBe('Enter a whole number, 1 or more.')
    expect(errors.price).toBe('Enter a whole number, without the currency sign.')
  })

  it('enforces the name and description limits', () => {
    const errors = validateRoom({ ...room, name: 'x'.repeat(101), description: 'y'.repeat(1001) })
    expect(errors.name).toBe('Use 100 characters or fewer.')
    expect(errors.description).toBe('Use 1000 characters or fewer.')
  })
})

describe('validateBranch', () => {
  it('accepts a complete branch', () => {
    expect(validateBranch('Osaka Namba', 'ct-osaka', '2-14-7 Namba, Chuo-ku')).toEqual({})
  })

  it('names every missing field', () => {
    expect(validateBranch('', '', ' ')).toEqual({
      name: 'Enter the branch name.',
      city: 'Choose the city.',
      address: 'Enter the street address.',
    })
  })
})

describe('digits', () => {
  it('drops thousands separators and spaces', () => {
    expect(digits('1,200 000')).toBe('1200000')
  })
})

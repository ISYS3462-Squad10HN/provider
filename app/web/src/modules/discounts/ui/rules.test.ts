import { describe, expect, it } from 'vitest'
import { discounted, parsePercentage, validatePackage } from './rules'

describe('parsePercentage', () => {
  it('reads plain numbers and a trailing % sign', () => {
    expect(parsePercentage('15')).toBe(15)
    expect(parsePercentage(' 15% ')).toBe(15)
  })

  it('rejects decimals and words', () => {
    expect(parsePercentage('12.5')).toBeNaN()
    expect(parsePercentage('ten')).toBeNaN()
  })
})

describe('validatePackage', () => {
  it('accepts a name and a whole percentage from 1 to 100', () => {
    expect(validatePackage('Winter 10%', '10')).toEqual({})
    expect(validatePackage('Free night', '100')).toEqual({})
  })

  it('asks for a name and a discount when both are empty', () => {
    expect(validatePackage('  ', '')).toEqual({
      name: 'Enter a package name.',
      percentage: 'Enter the discount, for example 10.',
    })
  })

  it('rejects 0, more than 100 and over-long names', () => {
    expect(validatePackage('a'.repeat(101), '0')).toEqual({
      name: 'Use 100 characters or fewer.',
      percentage: 'Enter a whole number from 1 to 100.',
    })
    expect(validatePackage('Winter', '101').percentage).toBeDefined()
  })
})

describe('discounted', () => {
  it('takes the percentage off and rounds to a whole amount', () => {
    expect(discounted(16000, 10)).toBe(14400)
    expect(discounted(9900, 15)).toBe(8415)
    expect(discounted(333, 50)).toBe(167)
  })
})

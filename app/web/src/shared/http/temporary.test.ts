import { describe, expect, it } from 'vitest'
import { HttpError } from './httpClient'
import { isFinalAnswer, isTemporary } from './temporary'

describe('isTemporary / isFinalAnswer', () => {
  it('treats network errors, 5xx and "not now" 4xx as temporary', () => {
    for (const error of [
      new TypeError('Failed to fetch'),
      new HttpError(500, null),
      new HttpError(503, null),
      new HttpError(408, null),
      new HttpError(425, null),
      new HttpError(429, null),
    ]) {
      expect(isTemporary(error)).toBe(true)
      expect(isFinalAnswer(error)).toBe(false)
    }
  })

  it('treats other 4xx as the server’s answer', () => {
    for (const status of [400, 403, 404, 409, 410, 422]) {
      expect(isFinalAnswer(new HttpError(status, null))).toBe(true)
      expect(isTemporary(new HttpError(status, null))).toBe(false)
    }
  })
})

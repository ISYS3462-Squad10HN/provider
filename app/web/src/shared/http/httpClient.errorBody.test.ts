import { afterEach, describe, expect, it, vi } from 'vitest'
import { fieldErrors, httpClient, HttpError } from './httpClient'

afterEach(() => vi.unstubAllGlobals())

describe('httpClient error bodies', () => {
  const failWith = (body: string | null, type: string) =>
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(new Response(body, { status: 409, headers: { 'Content-Type': type } })),
    )
  const failure = () => httpClient.put('/providers/me', {}).catch((error: unknown) => error)

  for (const type of [
    'application/problem+json',
    'application/problem+json;charset=UTF-8',
    'application/json',
  ])
    it(`reads the message and the field errors sent as ${type}`, async () => {
      failWith(
        JSON.stringify({
          status: 409,
          detail: 'Profile could not be updated',
          errors: [{ field: 'email', message: 'Another account already uses this email.' }],
        }),
        type,
      )
      const error = await failure()
      expect(error).toMatchObject({ status: 409, message: 'Profile could not be updated' })
      expect(fieldErrors(error)).toEqual({ email: 'Another account already uses this email.' })
    })

  for (const { what, body } of [
    { what: 'empty', body: null },
    { what: 'cut off', body: '{"detail":' },
  ])
    it(`keeps the status when the JSON body is ${what}`, async () => {
      failWith(body, 'application/json')
      const error = await failure()
      expect(error).toBeInstanceOf(HttpError)
      expect(error).toMatchObject({ status: 409 })
    })
})

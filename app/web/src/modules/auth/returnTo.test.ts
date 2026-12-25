import { afterEach, expect, it, vi } from 'vitest'
import { rememberReturn, takeReturn } from './returnTo'

afterEach(() => {
  vi.unstubAllGlobals()
  sessionStorage.clear()
})

it('goes back to the kept address once, then to Bookings', () => {
  rememberReturn('/branches?page=2')
  expect([takeReturn(), takeReturn()]).toEqual(['/branches?page=2', '/bookings'])
})

it('ends on Bookings, not on an error, when the browser blocks sessionStorage', () => {
  const blocked = () => {
    throw new DOMException('The operation is insecure.', 'SecurityError')
  }
  vi.stubGlobal('sessionStorage', {
    getItem: blocked,
    setItem: blocked,
    removeItem: blocked,
    clear: () => {},
  })
  rememberReturn('/branches')
  expect(takeReturn()).toBe('/bookings')
})

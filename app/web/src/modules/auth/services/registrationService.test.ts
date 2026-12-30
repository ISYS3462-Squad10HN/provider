import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

it.each([
  ['', true],
  ['/auth,/catalogue', false],
])('shows sample registration only when all services are mocked (%s)', async (liveApi, enabled) => {
  vi.stubEnv('DEV', true)
  vi.stubEnv('VITE_MOCK_API', 'true')
  vi.stubEnv('VITE_LIVE_API', liveApi)
  const { registrationDemoEnabled } = await import('./registrationService')
  expect(registrationDemoEnabled).toBe(enabled)
})

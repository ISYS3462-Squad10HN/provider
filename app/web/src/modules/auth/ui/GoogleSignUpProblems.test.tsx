import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { Failure, OFFLINE, press, renderScreen, stubServer, type } from '@/test/screen'
import { CompleteSignUpForm } from './CompleteSignUpForm'

const EXCHANGE = 'POST /auth/sso/exchange'
const REGISTER = 'POST /auth/sso/register'
const NEW_LINK = 'This sign-in link doesn’t work any more'

function open(query: string, answers: Record<string, unknown> = {}) {
  const server = stubServer({
    'GET /auth/countries': [{ code: 'JP', name: 'Japan' }],
    [EXCHANGE]: {
      status: 'REGISTRATION_REQUIRED',
      ticket: 't-1',
      email: 'aiko@example.test',
      name: 'Aiko',
      missingFields: ['phone', 'countryCode', 'companyName', 'address'],
    },
    ...answers,
  })
  renderScreen(
    [{ path: '/register/complete', element: <CompleteSignUpForm /> }],
    '/register/complete' + query,
  )
  return server
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  useSessionStore.getState().signOut()
})

describe('F-05 when Google sign-up can’t go on', () => {
  it('asks for a new link when the address has no ticket, without asking the service', async () => {
    const server = open('')
    expect(await screen.findByRole('heading', { name: NEW_LINK })).toBeTruthy()
    expect(server.calls(EXCHANGE)).toHaveLength(0)
  })

  it('asks for a new link when the ticket belongs to an account that exists already', async () => {
    open('?ticket=t-1', {
      [EXCHANGE]: { status: 'AUTHENTICATED', tokens: { accessToken: 'jwe' } },
    })
    expect(await screen.findByRole('heading', { name: NEW_LINK })).toBeTruthy()
    expect(useSessionStore.getState().accessToken).toBeFalsy()
  })

  it('tries the same ticket again after an outage', async () => {
    const server = open('?ticket=t-1', { [EXCHANGE]: new Failure(503) })
    const again = await screen.findByRole('button', { name: 'Try again' })
    server.answer(EXCHANGE, {
      status: 'REGISTRATION_REQUIRED',
      ticket: 't-1',
      email: 'aiko@example.test',
      name: 'Aiko',
      missingFields: ['phone', 'countryCode', 'companyName', 'address'],
    })
    fireEvent.click(again)
    expect(await screen.findByLabelText(/Company name/)).toBeTruthy()
  })

  it.each([
    ['an outage', new Failure(503), /Sign-up is temporarily unavailable. What you typed is kept/],
    ['no connection', OFFLINE, /Couldn’t finish sign-up. Check your connection/],
  ])('keeps what was typed after %s', async (_, failure, message) => {
    const server = open('?ticket=t-1', { [REGISTER]: failure })
    await screen.findByRole('option', { name: 'Japan' })
    type(/Company name/, 'Tanaka Inn')
    type(/Country of residence/, 'JP')
    type(/Address/, '1-2-3 Namba, Osaka')
    type(/Number/, '090 1234 5678')
    press('Save and continue')
    expect(await screen.findByText(message)).toBeTruthy()
    expect(screen.getByLabelText<HTMLInputElement>(/Company name/).value).toBe('Tanaka Inn')
    expect(server.calls(REGISTER)).toHaveLength(1)
  })
})

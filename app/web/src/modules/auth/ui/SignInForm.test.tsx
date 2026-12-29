import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { Failure, OFFLINE, press, renderScreen, stubServer, type } from '@/test/screen'
import { takeReturn } from '../returnTo'
import { SignInForm } from './SignInForm'

const provider = { id: 'p-1', email: 'reception@sakurastay.jp', companyName: 'Sakura Stay' }
const LOGIN = 'POST /auth/login'

function open(from?: string) {
  const server = stubServer({
    [LOGIN]: { accessToken: 'token-1', provider },
    'GET /providers/me': provider,
  })
  const { router } = renderScreen(
    [
      { path: '/sign-in', element: <SignInForm /> },
      { path: '*', element: <p>inside</p> },
    ],
    '/sign-in',
  )
  if (from) void router.navigate('/sign-in', { state: { from } })
  return { server, router }
}
const id = () => screen.getByLabelText(/Email or phone/) as HTMLInputElement
const password = () => screen.getByLabelText(/^Password/) as HTMLInputElement

function fill(identifier = 'reception@sakurastay.jp', secret = 'Secret-1') {
  type(/Email or phone/, identifier)
  type(/^Password/, secret)
}

beforeEach(() => useSessionStore.getState().signOut())
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  useSessionStore.getState().signOut()
})

describe('F-01 sign in', () => {
  it('signs in and opens Bookings', async () => {
    const { server, router } = open()
    fill('  reception@sakurastay.jp ')
    press('Sign in')
    await waitFor(() => expect(router.state.location.pathname).toBe('/bookings'))
    expect(server.calls(LOGIN)[0].body).toEqual({
      identifier: 'reception@sakurastay.jp',
      password: 'Secret-1',
    })
    expect(useSessionStore.getState()).toMatchObject({ accessToken: 'token-1', provider })
  })

  it('goes back to the page that asked for sign-in, with its query', async () => {
    const { router } = open('/subscription/return?session_id=cs_1')
    await waitFor(() => expect(router.state.location.state).toBeTruthy())
    fill()
    press('Sign in')
    await waitFor(() => expect(router.state.location.pathname).toBe('/subscription/return'))
    expect(router.state.location.search).toBe('?session_id=cs_1')
  })

  it('remembers that page for the trip to Google', async () => {
    const { router } = open()
    const state = { from: '/subscription/return?session_id=cs_1' }
    await act(() => router.navigate('/sign-in', { state }))
    const google = screen.getByRole('link', { name: 'Continue with Google' })
    google.addEventListener('click', (event) => event.preventDefault())
    fireEvent.click(google)
    expect(takeReturn()).toBe('/subscription/return?session_id=cs_1')
  })

  it('requires a calling code for a local phone number', async () => {
    const { server } = open()
    fill('090 1234 5678')
    press('Sign in')
    expect(await screen.findByText(/Choose a country calling code/)).toBeTruthy()
    const country = screen.getByLabelText('Country calling code')
    await waitFor(() => expect(document.activeElement).toBe(country))
    expect(country.getAttribute('aria-invalid')).toBe('true')
    expect(server.calls(LOGIN)).toHaveLength(0)

    fireEvent.change(country, { target: { value: 'JP' } })
    press('Sign in')
    await waitFor(() => expect(server.calls(LOGIN)).toHaveLength(1))
    expect(server.calls(LOGIN)[0].body).toMatchObject({ identifier: '+819012345678' })
  })

  it.each([
    ['401', new Failure(401), /password is incorrect/],
    ['403', new Failure(403), /activate your account/],
    ['423', new Failure(423), /Too many failed attempts/],
    ['429', new Failure(429), /Wait a moment and try again/],
    ['503', new Failure(503), /isn’t a wrong password/],
    ['no connection', OFFLINE, /Check your connection/],
  ])('says what went wrong on %s and keeps what was typed', async (_, failure, message) => {
    const { server, router } = open()
    server.answer(LOGIN, failure)
    fill()
    press('Sign in')
    expect(await screen.findByText(message)).toBeTruthy()
    expect([id().value, password().value]).toEqual(['reception@sakurastay.jp', 'Secret-1'])
    expect(router.state.location.pathname).toBe('/sign-in')
    expect(useSessionStore.getState().accessToken).toBeNull()
    // A wrong password is an answer: it must not start a token refresh.
    expect(server.calls('POST /auth/refresh')).toHaveLength(0)
  })
})

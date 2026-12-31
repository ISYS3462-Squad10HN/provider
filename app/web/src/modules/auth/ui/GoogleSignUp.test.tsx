import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { urls } from '@/shared/config/urls'
import { HttpError } from '@/shared/http/httpClient'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { errorIsAtTheButtons } from '@/test/screen'
import { rememberReturn, takeReturn } from '../returnTo'
import { authService, type SsoExchange } from '../services/authService'
import { CompleteSignUpForm } from './CompleteSignUpForm'
import { GoogleCallback } from './GoogleCallback'
import { RegisterForm } from './RegisterForm'

afterEach(cleanup)

const newProvider = (email: string | null): SsoExchange => ({
  status: 'REGISTRATION_REQUIRED',
  ticket: 't-1',
  email,
  name: 'Aiko Tanaka',
  missingFields: [
    ...(email ? [] : (['email'] as const)),
    'phone',
    'countryCode',
    'companyName',
    'address',
  ],
})

function ReturnPage() {
  const location = useLocation()
  return <p>back at {location.pathname + location.search}</p>
}

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/register" element={<RegisterForm />} />
          <Route path="/auth/callback" element={<GoogleCallback />} />
          <Route path="/register/complete" element={<CompleteSignUpForm />} />
          <Route path="/bookings" element={<p>bookings page</p>} />
          <Route path="/subscription/return" element={<ReturnPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

async function fillIn() {
  fireEvent.change(await screen.findByLabelText(/Company name/), {
    target: { value: 'Tanaka Inn' },
  })
  const country = screen.getByLabelText(/Country of residence/)
  await screen.findByRole('option', { name: 'Japan' })
  fireEvent.change(country, { target: { value: 'JP' } })
  fireEvent.change(screen.getByLabelText(/Address/), { target: { value: '1-2-3 Namba, Osaka' } })
  fireEvent.change(screen.getByLabelText(/Number/), { target: { value: '090 1234 5678' } })
}

beforeEach(() => {
  vi.spyOn(authService, 'countries').mockResolvedValue([
    { code: 'JP', name: 'Japan' },
    { code: 'KR', name: 'South Korea' },
  ])
  vi.spyOn(authService, 'me').mockResolvedValue({
    id: 'p-9',
    email: 'aiko.tanaka@gmail.com',
    companyName: 'Tanaka Inn',
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  useSessionStore.getState().signOut()
})

it('starts Google signup from registration without keeping an earlier sign-in destination', () => {
  const url = '/oauth2/authorization/google'
  vi.spyOn(authService, 'googleSignInUrl').mockReturnValue(url)
  rememberReturn('/subscription/return')
  renderAt('/register')

  const link = screen.getByRole('link', { name: 'Sign up with Google' })
  expect(link.getAttribute('href')).toBe(url)
  link.addEventListener('click', (event) => event.preventDefault())
  fireEvent.click(link)
  expect(takeReturn()).toBe('/bookings')
})

describe('Google callback', () => {
  it('signs a known provider in and opens Bookings', async () => {
    vi.spyOn(authService, 'ssoExchange').mockResolvedValue({
      status: 'AUTHENTICATED',
      tokens: { accessToken: 'jwe-1' },
    })
    renderAt('/auth/callback?ticket=t-0')
    expect(await screen.findByText('bookings page')).toBeTruthy()
    expect(useSessionStore.getState()).toMatchObject({
      accessToken: 'jwe-1',
      provider: { id: 'p-9' },
    })
  })

  it('comes back to the full address the person was signing in from (PR #94 case, through Google)', async () => {
    rememberReturn('/subscription/return?session_id=cs_1')
    vi.spyOn(authService, 'ssoExchange').mockResolvedValue({
      status: 'AUTHENTICATED',
      tokens: { accessToken: 'jwe-1' },
    })
    renderAt('/auth/callback?ticket=t-0')
    expect(await screen.findByText('back at /subscription/return?session_id=cs_1')).toBeTruthy()
    expect(sessionStorage.getItem('sign-in-return')).toBeNull()
  })

  it('never follows an address outside the app', async () => {
    sessionStorage.setItem('sign-in-return', '//evil.example/x')
    vi.spyOn(authService, 'ssoExchange').mockResolvedValue({
      status: 'AUTHENTICATED',
      tokens: { accessToken: 'jwe-1' },
    })
    renderAt('/auth/callback?ticket=t-0')
    expect(await screen.findByText('bookings page')).toBeTruthy()
  })

  it('sends a new provider to F-05', async () => {
    vi.spyOn(authService, 'ssoExchange').mockResolvedValue(newProvider('aiko.tanaka@gmail.com'))
    renderAt('/auth/callback?ticket=t-1')
    expect(
      await screen.findByRole('heading', { name: 'Finish setting up your account' }),
    ).toBeTruthy()
  })

  it.each([
    ['rate-limited', new HttpError(429, null)],
    ['unreachable', new TypeError('Failed to fetch')],
  ])('offers Try again, not a new link, when "who am I" is %s', async (_, error) => {
    vi.spyOn(authService, 'ssoExchange').mockResolvedValue({
      status: 'AUTHENTICATED',
      tokens: { accessToken: 'jwe-1' },
    })
    vi.mocked(authService.me).mockRejectedValueOnce(error)
    renderAt('/auth/callback?ticket=t-0')
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('bookings page')).toBeTruthy()
  })

  it('offers Google again when the ticket is old or used', async () => {
    vi.spyOn(authService, 'ssoExchange').mockRejectedValue(new HttpError(401, null))
    renderAt('/auth/callback?ticket=t-old')
    expect(
      await screen.findByRole('heading', { name: 'This sign-in link doesn’t work any more' }),
    ).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Continue with Google' })).toBeTruthy()
  })
})

describe('F-05 finish Google sign-up', () => {
  it('shows the Google email read-only, asks only for the rest, and arrives signed in on Bookings', async () => {
    vi.spyOn(authService, 'ssoExchange').mockResolvedValue(newProvider('aiko.tanaka@gmail.com'))
    const register = vi
      .spyOn(authService, 'ssoRegister')
      .mockResolvedValue({ accessToken: 'jwe-2' })
    renderAt('/register/complete?ticket=t-1')

    expect(await screen.findByText('aiko.tanaka@gmail.com')).toBeTruthy()
    expect(screen.queryByRole('textbox', { name: /Email/ })).toBeNull()
    await fillIn()
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }))

    expect(await screen.findByText('bookings page')).toBeTruthy()
    expect(register).toHaveBeenCalledWith({
      ticket: 't-1',
      phone: '+819012345678',
      countryCode: 'JP',
      companyName: 'Tanaka Inn',
      address: '1-2-3 Namba, Osaka',
    })
    expect(useSessionStore.getState().accessToken).toBe('jwe-2')
  })

  it.each([
    ['', false],
    [', also when the sign-in needed a second try', true],
  ])('goes back to the page that asked for sign-in%s', async (_, secondTry) => {
    rememberReturn('/subscription/return?session_id=cs_1')
    vi.spyOn(authService, 'ssoExchange').mockResolvedValue(newProvider('aiko.tanaka@gmail.com'))
    vi.spyOn(authService, 'ssoRegister').mockResolvedValue({ accessToken: 'jwe-2' })
    if (secondTry) vi.mocked(authService.me).mockRejectedValueOnce(new HttpError(503, null))
    renderAt('/register/complete?ticket=t-1')

    await fillIn()
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }))
    if (secondTry) fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('back at /subscription/return?session_id=cs_1')).toBeTruthy()
  })

  it('keeps the new account when only the sign-in after it fails, and retries just that', async () => {
    vi.spyOn(authService, 'ssoExchange').mockResolvedValue(newProvider('aiko.tanaka@gmail.com'))
    const register = vi
      .spyOn(authService, 'ssoRegister')
      .mockResolvedValue({ accessToken: 'jwe-2' })
    const me = vi.mocked(authService.me)
    const profile = await me()
    me.mockClear()
    me.mockRejectedValueOnce(new HttpError(503, null)).mockResolvedValueOnce(profile)
    renderAt('/register/complete?ticket=t-1')

    await fillIn()
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }))

    expect(await screen.findByRole('heading', { name: 'Your account is ready' })).toBeTruthy()
    expect(screen.getByText('We couldn’t sign you in yet. Try again in a minute.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByText('bookings page')).toBeTruthy()
    expect(register).toHaveBeenCalledTimes(1)
    expect(me).toHaveBeenCalledTimes(2)
    expect(useSessionStore.getState().provider?.id).toBe(profile.id)
  })

  it('asks for an email when Google gave none', async () => {
    vi.spyOn(authService, 'ssoExchange').mockResolvedValue(newProvider(null))
    renderAt('/register/complete?ticket=t-1')
    expect(await screen.findByRole('textbox', { name: /Email/ })).toBeTruthy()
  })

  it('keeps what was typed when the phone or email is already used', async () => {
    vi.spyOn(authService, 'ssoExchange').mockResolvedValue(newProvider('aiko.tanaka@gmail.com'))
    vi.spyOn(authService, 'ssoRegister').mockRejectedValue(new HttpError(409, null))
    renderAt('/register/complete?ticket=t-1')
    await fillIn()
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }))

    expect(
      await screen.findByText(/Another account already uses this phone number or email/),
    ).toBeTruthy()
    expect(errorIsAtTheButtons(/Another account already uses/, 'Save and continue')).toBe(true)
    expect((screen.getByLabelText(/Company name/) as HTMLInputElement).value).toBe('Tanaka Inn')
  })

  it('shows the service’s field errors on the fields', async () => {
    vi.spyOn(authService, 'ssoExchange').mockResolvedValue(newProvider('aiko.tanaka@gmail.com'))
    vi.spyOn(authService, 'ssoRegister').mockRejectedValue(
      new HttpError(400, { errors: [{ field: 'phone', message: 'Invalid value' }] }),
    )
    renderAt('/register/complete?ticket=t-1')
    await fillIn()
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }))
    expect(await screen.findByText('Check the phone number and its calling code.')).toBeTruthy()
  })

  it('offers Google again when the ticket runs out while the form is open', async () => {
    vi.spyOn(authService, 'ssoExchange').mockResolvedValue(newProvider('aiko.tanaka@gmail.com'))
    vi.spyOn(authService, 'ssoRegister').mockRejectedValue(new HttpError(401, null))
    renderAt('/register/complete?ticket=t-1')
    await fillIn()
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }))
    expect(
      await screen.findByRole('heading', { name: 'This sign-in link doesn’t work any more' }),
    ).toBeTruthy()
  })
})

describe('Google sign-in and sign-up when the first token is refused', () => {
  const me = { id: 'p-9', email: 'aiko.tanaka@gmail.com', companyName: 'Tanaka Inn' }
  /** The tokens "who am I" was asked with, and how many refreshes it took. */
  let asked: string[]
  let refreshes: number
  let outages: number

  // An account service that refuses the first token (jwe-1) and accepts the refreshed one (jwe-2).
  beforeEach(() => {
    vi.mocked(authService.me).mockRestore()
    asked = []
    refreshes = 0
    outages = 0
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      })
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        const body = init.body ? (JSON.parse(String(init.body)) as { ticket?: string }) : {}
        if (url.endsWith(urls.auth.ssoExchange))
          return json(
            body.ticket === 't-new'
              ? { ...newProvider(me.email), ticket: 't-new' }
              : { status: 'AUTHENTICATED', tokens: { accessToken: 'jwe-1' } },
          )
        if (url.endsWith(urls.auth.ssoRegister)) return json({ accessToken: 'jwe-1' })
        if (url.endsWith(urls.auth.refresh)) {
          refreshes += 1
          return json({ accessToken: 'jwe-2' })
        }
        if (!url.endsWith(urls.profile.me)) throw new Error(`Unexpected request: ${url}`)
        const token = new Headers(init.headers).get('Authorization') ?? 'none'
        asked.push(token)
        if (token !== 'Bearer jwe-2') return json({}, 401)
        if (outages > 0) {
          outages -= 1
          return json({}, 503)
        }
        return json(me)
      }),
    )
  })
  afterEach(() => vi.unstubAllGlobals())

  const flows: [string, () => Promise<void>][] = [
    [
      'sign-in',
      async () => {
        renderAt('/auth/callback?ticket=t-0')
      },
    ],
    [
      'sign-up',
      async () => {
        renderAt('/register/complete?ticket=t-new')
        await fillIn()
        fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }))
      },
    ],
  ]

  it.each(flows)('%s keeps the token that loaded the profile', async (_, start) => {
    await start()
    expect(await screen.findByText('bookings page')).toBeTruthy()
    expect(asked).toEqual(['Bearer jwe-1', 'Bearer jwe-2'])
    expect(useSessionStore.getState()).toMatchObject({ accessToken: 'jwe-2', provider: me })
  })

  it.each(flows)('%s tries again with the refreshed token, not the first one', async (_, start) => {
    outages = 1
    await start()
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('bookings page')).toBeTruthy()
    expect(asked).toEqual(['Bearer jwe-1', 'Bearer jwe-2', 'Bearer jwe-2'])
    expect(refreshes).toBe(1)
    expect(useSessionStore.getState()).toMatchObject({ accessToken: 'jwe-2', provider: me })
  })
})

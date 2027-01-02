import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installMockApi } from '@/dev/mockApi'
import { authService } from '../services/authService'
import { registrationService } from '../services/registrationService'
import { ActivationForm } from './ActivationForm'
import { RegisterForm } from './RegisterForm'

vi.mock('../services/registrationService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/registrationService')>()),
  registrationDemoEnabled: true,
}))

function renderFlow(path = '/register') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/register" element={<RegisterForm />} />
          <Route path="/activate" element={<ActivationForm />} />
          <Route path="/sign-in" element={<h1>Sign in</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

async function fillForm(email = 'desk@sample.jp') {
  await screen.findByRole('option', { name: 'South Korea' }, { timeout: 5000 })
  fireEvent.change(screen.getByLabelText(/company name/i), { target: { value: 'Sample Stay' } })
  fireEvent.change(screen.getByLabelText(/address/i, { selector: '[name="address"]' }), {
    target: { value: '1 Sample Street' },
  })
  fireEvent.change(screen.getByLabelText(/country of residence/i), { target: { value: 'KR' } })
  fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: email } })
  fireEvent.change(screen.getByLabelText(/calling code/i), { target: { value: 'JP' } })
  fireEvent.change(screen.getByLabelText(/phone number/i), { target: { value: '090 1234-9876' } })
  fireEvent.change(screen.getByLabelText(/^password/i, { selector: 'input[name="password"]' }), {
    target: { value: 'Sample1!' },
  })
  fireEvent.change(screen.getByLabelText(/repeat password/i), { target: { value: 'Sample1!' } })
}

const submitRegistration = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Create account' }))

describe('provider registration and activation fixture', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
    installMockApi()
  })
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('submits residence and calling code independently, then activates a one-use sample link', async () => {
    const register = vi.spyOn(registrationService, 'register')
    renderFlow()
    await fillForm()
    submitRegistration()
    const preview = await screen.findByRole('link', { name: 'Open sample activation link' })
    expect(register).toHaveBeenCalledWith(
      {
        companyName: 'Sample Stay',
        address: '1 Sample Street',
        countryCode: 'KR',
        email: 'desk@sample.jp',
        phone: '+819012349876',
        password: 'Sample1!',
        repeatPassword: 'Sample1!',
      },
      expect.anything(),
    )
    const href = preview.getAttribute('href') ?? ''
    fireEvent.click(preview)
    fireEvent.click(await screen.findByRole('button', { name: 'Activate account' }))
    const ready = await screen.findByRole('heading', { name: 'Your account is ready' })
    expect(document.activeElement).toBe(ready)
    fireEvent.click(screen.getByRole('link', { name: 'Sign in' }))
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeTruthy()

    const token = new URL(href, 'http://localhost').searchParams.get('token') ?? ''
    await expect(registrationService.activate(token)).rejects.toMatchObject({ status: 404 })
    for (const identifier of ['desk@sample.jp', '+819012349876']) {
      await expect(authService.signIn({ identifier, password: 'Sample1!' })).resolves.toMatchObject(
        {
          accessToken: expect.any(String),
        },
      )
    }
  })

  it('rejects incomplete and invalid inputs without submitting them', async () => {
    const register = vi.spyOn(registrationService, 'register')
    renderFlow()
    await screen.findByRole('option', { name: 'South Korea' })
    submitRegistration()
    expect(document.activeElement).toBe(screen.getByLabelText(/company name/i))
    await fillForm('bad@email')
    fireEvent.change(screen.getByLabelText(/phone number/i), { target: { value: '1234567890123' } })
    fireEvent.change(screen.getByLabelText(/^password/i, { selector: 'input[name="password"]' }), {
      target: { value: 'weak' },
    })
    submitRegistration()
    expect(screen.getByText(/enter an email like/i)).toBeTruthy()
    expect(screen.getByText('Enter 4 to 12 digits after the calling code.')).toBeTruthy()
    expect(screen.getByText('Repeat the same password.')).toBeTruthy()
    expect(
      screen
        .getByLabelText(/^password/i, { selector: 'input[name="password"]' })
        .getAttribute('aria-invalid'),
    ).toBe('true')
    expect(register).not.toHaveBeenCalled()
  })

  it('keeps company and address within the limits Profile can edit', async () => {
    const register = vi.spyOn(registrationService, 'register')
    renderFlow()
    await fillForm()
    for (const name of ['Company name', 'Address']) {
      fireEvent.change(screen.getByRole('textbox', { name }), {
        target: { value: 'a'.repeat(201) },
      })
    }
    submitRegistration()
    expect(screen.getAllByText('Use 200 characters or fewer.')).toHaveLength(2)
    expect(register).not.toHaveBeenCalled()
  })

  it('shows a duplicate email error on the field and restores focus to it', async () => {
    renderFlow()
    await fillForm('Reception@sakurastay.jp')
    submitRegistration()
    expect(await screen.findByText(/already uses this email/i)).toBeTruthy()
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByLabelText(/email address/i)),
    )
    expect(screen.getByRole('button', { name: 'Create account' }).hasAttribute('disabled')).toBe(
      false,
    )
  })

  it.each([
    ['expired-sample', 'This activation link has expired.'],
    ['unknown-sample', 'This activation link is invalid.'],
  ])('explains a rejected activation link (%s)', async (token, message) => {
    renderFlow(`/activate?token=${token}`)
    fireEvent.click(screen.getByRole('button', { name: 'Activate account' }))
    expect(await screen.findByText(message)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Back to registration' })).toBeTruthy()
  })

  it('shows how to recover when the link omits its token', () => {
    renderFlow('/activate')
    expect(screen.getByText('This activation link is invalid.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Back to registration' })).toBeTruthy()
  })
})

describe('Account REST registration contract', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('sends both passwords to Account and shows check-email feedback without a preview link', async () => {
    const fetch = vi.fn(async (url: string) => {
      if (url === '/api/auth/countries') return Response.json([{ code: 'KR', name: 'South Korea' }])
      return Response.json({ status: 'ACTIVATION_REQUIRED' })
    })
    vi.stubGlobal('fetch', fetch)
    renderFlow()
    await fillForm()
    submitRegistration()

    await screen.findByRole('heading', { name: 'Check your email' })
    expect(screen.queryByRole('link', { name: 'Open sample activation link' })).toBeNull()
    expect(fetch).toHaveBeenLastCalledWith(
      '/api/auth/register/local',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          companyName: 'Sample Stay',
          address: '1 Sample Street',
          countryCode: 'KR',
          email: 'desk@sample.jp',
          phone: '+819012349876',
          password: 'Sample1!',
          repeatPassword: 'Sample1!',
        }),
      }),
    )
  })

  it('can resend from the check-email screen and request a new link for a different email', async () => {
    const fetch = vi.fn(async (url: string) => {
      if (url === '/api/auth/countries') return Response.json([{ code: 'KR', name: 'South Korea' }])
      return Response.json({ status: 'ACTIVATION_REQUIRED' })
    })
    vi.stubGlobal('fetch', fetch)
    renderFlow()
    await fillForm()
    submitRegistration()

    fireEvent.click(await screen.findByRole('button', { name: /didn’t get it/i }))
    await screen.findByText(/pending for desk@sample.jp/)
    expect(fetch).toHaveBeenLastCalledWith(
      '/api/auth/activation/resend',
      expect.objectContaining({ method: 'POST', body: '{"email":"desk@sample.jp"}' }),
    )
    const anotherEmail = screen.getByRole('button', { name: 'Use another email' })
    expect(document.activeElement).toBe(anotherEmail)
    fireEvent.click(anotherEmail)
    const email = screen.getByRole('textbox', { name: 'Email address' })
    expect(document.activeElement).toBe(email)
    fireEvent.change(email, { target: { value: 'other@sample.jp' } })
    fireEvent.click(screen.getByRole('button', { name: 'Request a new activation link' }))
    expect(await screen.findByText(/pending for other@sample.jp/)).toBeTruthy()
  })

  it('turns backend field errors into feedback without exposing the raw messages', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === '/api/auth/countries')
          return Response.json([{ code: 'KR', name: 'South Korea' }])
        return Response.json(
          {
            errors: [{ field: 'phone', message: 'Invalid value' }],
          },
          { status: 400 },
        )
      }),
    )
    renderFlow()
    await fillForm()
    submitRegistration()
    expect(await screen.findByText('Check the phone number and its calling code.')).toBeTruthy()
    expect(screen.queryByText('Invalid value')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Phone number' }))
  })

  it.each([
    [429, 'Too many requests. Wait a moment and try again.'],
    [503, 'Registration is temporarily unavailable.'],
    [409, 'Another account already uses this email or phone number.'],
  ])('preserves the form when Account returns %s', async (status, message) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === '/api/auth/countries')
          return Response.json([{ code: 'KR', name: 'South Korea' }])
        return Response.json({}, { status })
      }),
    )
    renderFlow()
    await fillForm()
    submitRegistration()
    expect((await screen.findByRole('alert')).textContent).toContain(message)
    expect((screen.getByRole('textbox', { name: 'Email address' }) as HTMLInputElement).value).toBe(
      'desk@sample.jp',
    )
  })

  it('offers to request a new activation link after Account rejects the old one', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json(
          { detail: 'Invalid credentials' },
          {
            status: 401,
            headers: { 'Content-Type': 'application/problem+json' },
          },
        ),
      )
      .mockResolvedValueOnce(Response.json({ status: 'ACTIVATION_EMAIL_SENT' }))
    vi.stubGlobal('fetch', fetch)
    renderFlow('/activate?token=expired')

    fireEvent.click(screen.getByRole('button', { name: 'Activate account' }))
    await screen.findByText(/may have expired or already been used/)
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeTruthy()
    expect(fetch).toHaveBeenNthCalledWith(
      1,
      '/api/auth/activate',
      expect.objectContaining({ method: 'POST', body: '{"activationToken":"expired"}' }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Send a new link' }))
    const email = screen.getByRole('textbox', { name: 'Email address' })
    expect(document.activeElement).toBe(email)
    fireEvent.change(email, { target: { value: 'desk@sample.jp' } })
    fireEvent.click(screen.getByRole('button', { name: 'Request a new activation link' }))
    await screen.findByText(/a new link has been requested/)
    expect(fetch).toHaveBeenNthCalledWith(
      2,
      '/api/auth/activation/resend',
      expect.objectContaining({ method: 'POST', body: '{"email":"desk@sample.jp"}' }),
    )
  })
})

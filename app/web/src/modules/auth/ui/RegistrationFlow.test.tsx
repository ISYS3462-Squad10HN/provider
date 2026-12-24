import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installMockApi } from '@/dev/mockApi'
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
  await screen.findByRole('option', { name: 'South Korea' })
  fireEvent.change(screen.getByLabelText(/company name/i), { target: { value: 'Sample Stay' } })
  fireEvent.change(screen.getByLabelText(/address/i, { selector: '[name="address"]' }), {
    target: { value: '1 Sample Street' },
  })
  fireEvent.change(screen.getByLabelText(/country of residence/i), { target: { value: 'KR' } })
  fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: email } })
  fireEvent.change(screen.getByLabelText(/calling code/i), { target: { value: '+81' } })
  fireEvent.change(screen.getByLabelText(/phone number/i), { target: { value: '90 1234-5678' } })
  fireEvent.change(screen.getByLabelText(/^password/i), { target: { value: 'Sample1!' } })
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
        phone: '+819012345678',
        password: 'Sample1!',
        repeatPassword: 'Sample1!',
      },
      expect.anything(),
    )
    const href = preview.getAttribute('href') ?? ''
    fireEvent.click(preview)
    fireEvent.click(await screen.findByRole('button', { name: 'Activate account' }))
    expect(await screen.findByRole('heading', { name: 'Account activated' })).toBeTruthy()
    fireEvent.click(screen.getByRole('link', { name: 'Continue to sign in' }))
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeTruthy()

    const token = new URL(href, 'http://localhost').searchParams.get('token') ?? ''
    await expect(registrationService.activate(token)).rejects.toMatchObject({ status: 404 })
  })

  it('rejects incomplete and invalid inputs without submitting them', async () => {
    const register = vi.spyOn(registrationService, 'register')
    renderFlow()
    await screen.findByRole('option', { name: 'South Korea' })
    submitRegistration()
    expect(document.activeElement).toBe(screen.getByLabelText(/company name/i))
    await fillForm('bad@email')
    fireEvent.change(screen.getByLabelText(/phone number/i), { target: { value: '1234567890123' } })
    fireEvent.change(screen.getByLabelText(/^password/i), { target: { value: 'weak' } })
    submitRegistration()
    expect(screen.getByText(/enter an email like/i)).toBeTruthy()
    expect(screen.getByText('Enter 1 to 12 digits after the calling code.')).toBeTruthy()
    expect(screen.getByText('Repeat the same password.')).toBeTruthy()
    expect(screen.getByLabelText(/^password/i).getAttribute('aria-invalid')).toBe('true')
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

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { signInIdentifier } from './rules'
import { SignInForm } from './SignInForm'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  useSessionStore.getState().signOut()
})

describe('F-01 sign in with a phone number', () => {
  it('signs in with the number typed as in our own example', async () => {
    // Like the account service: the stored number, or "Invalid credentials".
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (url, init) => {
      if (String(url) === '/api/providers/me')
        return json({ id: 'p-1', email: 'reception@sakurastay.jp', companyName: 'Sakura Stay' })
      const { identifier } = JSON.parse(String(init?.body)) as { identifier: string }
      return identifier === '+819012345678'
        ? json({ accessToken: 'token-1' })
        : json({ detail: 'Invalid credentials' }, 401)
    })
    vi.stubGlobal('fetch', fetchMock)
    const router = createMemoryRouter(
      [
        { path: '/sign-in', element: <SignInForm /> },
        { path: '*', element: <p>inside</p> },
      ],
      { initialEntries: ['/sign-in'] },
    )
    render(
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )

    fireEvent.change(screen.getByLabelText(/Email or phone/), {
      target: { value: '+81 90 1234 5678' },
    })
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'Secret-1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/bookings'))
  })
})

describe('signInIdentifier', () => {
  it.each([
    ['+81 90 1234 5678', '+819012345678'],
    // The service can have stored the number with this 0.
    ['+81 090-1234-5678', '+8109012345678'],
    ['+8109012345678', '+8109012345678'],
    [' +82 10 5555 6666 ', '+821055556666'],
    ['+39 06 1234 5678', '+390612345678'],
    ['+819012345678', '+819012345678'],
    [' Front-Desk@sakurastay.jp ', 'Front-Desk@sakurastay.jp'],
  ])('%j → %j', (typed, sent) => {
    expect(signInIdentifier(typed)).toBe(sent)
  })
})

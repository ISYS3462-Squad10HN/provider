import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SignInPage } from './SignInPage'

afterEach(cleanup)

vi.mock('@/modules/auth', () => ({ SignInForm: () => <p>sign-in form</p> }))

const open = (state: unknown) =>
  render(
    <MemoryRouter initialEntries={[{ pathname: '/sign-in', state }]}>
      <SignInPage />
    </MemoryRouter>,
  )

describe('SignInPage', () => {
  it('first says the session ran out, then shows the form (S-03)', () => {
    open({ from: '/branches', expired: true })
    expect(screen.getByRole('heading', { name: 'You were signed out' })).toBeTruthy()
    expect(screen.queryByText('sign-in form')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(screen.getByText('sign-in form')).toBeTruthy()
  })

  it('goes straight to the form otherwise', () => {
    open({ from: '/branches' })
    expect(screen.getByText('sign-in form')).toBeTruthy()
  })
})

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SignInForm } from './SignInForm'

const { mutate } = vi.hoisted(() => ({ mutate: vi.fn() }))
vi.mock('../hooks/useSignIn', () => ({
  useSignIn: () => ({ mutate, isError: false, isPending: false }),
  signInErrorMessage: vi.fn(),
}))

function fill(identifier: string) {
  render(<MemoryRouter><SignInForm /></MemoryRouter>)
  fireEvent.change(screen.getByLabelText(/Email or phone number/), { target: { value: identifier } })
  fireEvent.change(screen.getByLabelText(/Password/), { target: { value: 'Example123!' } })
}

function submit() {
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
}

afterEach(() => {
  cleanup()
  mutate.mockClear()
})

describe('sign-in identifiers', () => {
  it('normalizes an international number with spaces and hyphens', () => {
    fill('+81 90-2262 2032')
    submit()
    expect(mutate).toHaveBeenCalledWith(
      { identifier: '+819022622032', password: 'Example123!' },
      expect.any(Object),
    )
  })

  it('requires a calling code for local numbers and combines it with the number', () => {
    fill('090226220   32')
    submit()
    expect(mutate).not.toHaveBeenCalled()
    fireEvent.change(screen.getByRole('combobox', { name: 'Country calling code' }), {
      target: { value: 'JP' },
    })
    submit()
    expect(mutate).toHaveBeenCalledWith(
      { identifier: '+819022622032', password: 'Example123!' },
      expect.any(Object),
    )
  })

  it('preserves email sign-in', () => {
    fill(' provider@example.test ')
    expect(screen.queryByRole('combobox')).toBeNull()
    submit()
    expect(mutate).toHaveBeenCalledWith(
      { identifier: 'provider@example.test', password: 'Example123!' },
      expect.any(Object),
    )
  })
})

import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { RequireAuth } from './RequireAuth'

vi.mock('@/modules/auth', () => ({
  useRestoreSession: () => ({ signedIn: false, checking: false }),
}))

function SignInSpy() {
  const from = (useLocation().state as { from?: string } | null)?.from
  return <p>back to: {from}</p>
}

describe('RequireAuth', () => {
  it('keeps the whole address, so Stripe’s return page still has its session_id after signing in', () => {
    render(
      <MemoryRouter initialEntries={['/subscription/return?session_id=cs_test_42#top']}>
        <Routes>
          <Route element={<RequireAuth />}>
            <Route path="/subscription/return" element={<p>payment result</p>} />
          </Route>
          <Route path="/sign-in" element={<SignInSpy />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(screen.getByText('back to: /subscription/return?session_id=cs_test_42#top')).toBeTruthy()
  })
})

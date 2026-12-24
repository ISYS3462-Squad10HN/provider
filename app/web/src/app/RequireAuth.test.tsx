import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { RequireAuth } from './RequireAuth'

afterEach(cleanup)

vi.mock('@/modules/auth', () => ({
  useRestoreSession: () => ({ signedIn: false, checking: false }),
}))

function SignInSpy() {
  const state = useLocation().state as { from?: string; expired?: boolean } | null
  return (
    <p>
      back to: {state?.from}
      {state?.expired ? ' (session ran out)' : ''}
    </p>
  )
}

afterEach(() => useSessionStore.getState().signOut())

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

  it('tells sign-in the session ran out, and where to go back to (S-03)', () => {
    useSessionStore.getState().expire()
    render(
      <MemoryRouter initialEntries={['/branches/b-1']}>
        <Routes>
          <Route element={<RequireAuth />}>
            <Route path="/branches/:id" element={<p>branch</p>} />
          </Route>
          <Route path="/sign-in" element={<SignInSpy />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(screen.getByText('back to: /branches/b-1 (session ran out)')).toBeTruthy()
  })
})

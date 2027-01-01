// Typing is never lost without a question: leaving the page, closing the tab, and a second Esc on a dialog.
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CataloguePage } from '@/pages/CataloguePage'
import { ProfilePage } from '@/pages/ProfilePage'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { gardenDouble, oneBranch } from './catalogue'
import { dialog, press, renderScreen, signIn, stubServer, type } from './screen'

const profile = {
  id: 'p-1',
  companyName: 'Sakura Stay',
  category: 'HOTEL',
  email: 'reception@sakurastay.jp',
  phone: '+819012345678',
  address: '1-2-3 Namba, Osaka',
  countryCode: 'JP',
  logoUrl: null,
  authMethod: 'LOCAL',
}

function open(path: string) {
  const server = stubServer({
    ...oneBranch,
    'GET /catalogue/JP/branches/br-1/rooms': [gardenDouble],
    'GET /bookings/counts': { PENDING: 0, CONFIRMED: 0, CANCELLED: 0, ARCHIVED: 0 },
    'GET /providers/me': profile,
    'GET /auth/countries': [{ code: 'JP', name: 'Japan' }],
    'GET /subscriptions/partner-network': { active: false, status: 'NONE' },
  })
  const { router } = renderScreen(
    [
      { path: '/branches', element: <CataloguePage /> },
      { path: '/profile', element: <ProfilePage /> },
      { path: '/bookings', element: <p>bookings page</p> },
    ],
    path,
  )
  return { server, router }
}
const field = (label: RegExp) => screen.getByLabelText<HTMLInputElement>(label)
const closingTheTab = () => {
  const event = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(event)
  return event.defaultPrevented ? 'asks' : 'closes'
}

beforeEach(() => signIn())
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  useSessionStore.getState().signOut()
})

describe('Profile with unsaved changes', () => {
  it('asks before another page opens, and stays with the text when told to', async () => {
    const { router, server } = open('/profile')
    await screen.findByLabelText(/Company name/)
    type(/Company name/, 'Sakura Stay Kyoto')
    await act(() => router.navigate('/bookings'))
    press('Keep editing', await dialog('Discard your changes?'))
    expect(router.state.location.pathname).toBe('/profile')
    expect(field(/Company name/).value).toBe('Sakura Stay Kyoto')

    await act(() => router.navigate('/bookings'))
    press('Discard changes', await dialog('Discard your changes?'))
    expect(await screen.findByText('bookings page')).toBeTruthy()
    expect(server.calls('PUT /providers/me')).toHaveLength(0)
  })

  it('opens another page at once when nothing was typed, or the old text is back', async () => {
    const { router } = open('/profile')
    await screen.findByLabelText(/Company name/)
    expect(closingTheTab()).toBe('closes')
    type(/Company name/, 'Other')
    expect(closingTheTab()).toBe('asks')
    type(/Company name/, 'Sakura Stay')
    expect(closingTheTab()).toBe('closes')
    await act(() => router.navigate('/bookings'))
    expect(await screen.findByText('bookings page')).toBeTruthy()
  })
})

describe('A branch dialog with unsaved changes', () => {
  /** Chrome closes a dialog by itself at the second Esc. */
  const secondEsc = (form: HTMLElement) => {
    form.removeAttribute('open')
    fireEvent(form, new Event('close'))
  }

  it('comes back when the browser closes it anyway, with the question still on top', async () => {
    open('/branches')
    fireEvent.click(await screen.findByRole('button', { name: 'Add branch' }))
    const form = await dialog('Add a branch')
    type(/Branch name/, 'Osaka')
    fireEvent(form, new Event('cancel', { cancelable: true }))
    await dialog('Discard your changes?')
    secondEsc(form)
    expect(form.hasAttribute('open')).toBe(true)
    expect(await dialog('Discard your changes?')).toBeTruthy()
    expect(field(/Branch name/).value).toBe('Osaka')
    press('Discard changes', await dialog('Discard your changes?'))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
})

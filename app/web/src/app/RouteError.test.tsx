import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, Link, Outlet, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from './routes'

// The files of these pages are gone, as after a new release.
const missing = vi.hoisted(() => ({ files: true }))
vi.mock('@/pages/RegisterPage', () => ({
  get RegisterPage() {
    if (missing.files) throw new TypeError('Failed to fetch dynamically imported module')
    return () => <h1>Register</h1>
  },
}))
vi.mock('@/pages/RatingsPage', () => ({
  get RatingsPage() {
    if (missing.files) throw new TypeError('Failed to fetch dynamically imported module')
    return () => <h1>Ratings</h1>
  },
}))
vi.mock('@/pages/ProfilePage', () => ({
  ProfilePage: () => {
    throw new Error('crash')
  },
}))
vi.mock('./RequireAuth', () => ({ RequireAuth: () => <Outlet /> }))
vi.mock('./AppShell', () => ({
  AppShell: () => (
    <>
      <nav>
        <Link to="/ratings">Go to ratings</Link>
      </nav>
      <Outlet />
    </>
  ),
}))

const reload = vi.fn()
const server = vi.fn()

beforeEach(() => {
  missing.files = true
  sessionStorage.clear()
  reload.mockReset()
  server.mockReset().mockResolvedValue(new Response('<!doctype html>'))
  vi.stubGlobal('fetch', server)
  vi.stubGlobal('location', { ...window.location, reload })
  // The router and React report the errors these tests cause.
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const open = (address: string) =>
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [address] })} />)

describe('a page whose file is gone after a new release', () => {
  it.each(['/register', '/ratings'])('reloads %s once to get the new release', async (address) => {
    open(address)
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
    expect(server).toHaveBeenCalledWith('/', expect.objectContaining({ cache: 'no-store' }))
    expect(screen.queryByText(/Unexpected Application Error/)).toBeNull()
  })

  it('does not reload over and over when the page is still missing', async () => {
    open('/register')
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
    // The browser has loaded the app again.
    cleanup()
    open('/register')
    expect(await screen.findByRole('heading', { name: 'Back in a moment' })).toBeTruthy()
    expect(reload).toHaveBeenCalledTimes(1)
    expect(server).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(2))
  })

  it('reloads for the next release too', async () => {
    open('/register')
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
    cleanup()
    missing.files = false
    open('/register')
    await screen.findByRole('heading', { name: 'Register' })
    cleanup()
    missing.files = true
    open('/register')
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(2))
  })
})

describe('when the browser blocks sessionStorage', () => {
  beforeEach(() => {
    vi.stubGlobal('sessionStorage', {
      getItem: blocked,
      setItem: blocked,
      removeItem: blocked,
    })
  })
  const blocked = () => {
    throw new DOMException('The operation is insecure.', 'SecurityError')
  }

  it('still opens the page', async () => {
    missing.files = false
    open('/register')
    expect(await screen.findByRole('heading', { name: 'Register' })).toBeTruthy()
  })

  it('never reloads by itself, as that could go on forever; the button still does', async () => {
    open('/register')
    expect(await screen.findByRole('heading', { name: 'Back in a moment' })).toBeTruthy()
    expect(reload).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
  })
})

describe('a page that can’t load because the server can’t be reached', () => {
  it.each([
    ['no connection', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['503', () => Promise.resolve(new Response('', { status: 503 }))],
  ])('stays in the app instead of reloading: %s', async (_name, answer) => {
    server.mockImplementation(answer)
    open('/ratings')
    await screen.findByRole('heading', { name: 'Back in a moment' })
    expect(reload).not.toHaveBeenCalled()
    // The menu is still there.
    expect(screen.getByRole('link', { name: 'Go to ratings' })).toBeTruthy()

    // Still no answer: the button stays, so the keyboard focus does too.
    const retry = screen.getByRole('button', { name: 'Try again' })
    fireEvent.click(retry)
    expect(retry.getAttribute('aria-busy')).toBe('true')
    await waitFor(() => expect(retry.hasAttribute('aria-busy')).toBe(false))
    expect(retry.isConnected).toBe(true)
    expect(reload).not.toHaveBeenCalled()

    server.mockResolvedValue(new Response('<!doctype html>'))
    fireEvent.click(retry)
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
  })
})

describe('a page that crashes', () => {
  it('says so, keeps the menu, and does not reload on its own', async () => {
    open('/profile')
    await screen.findByRole('heading', { name: 'Something went wrong' })
    expect(server).not.toHaveBeenCalled()
    expect(reload).not.toHaveBeenCalled()

    missing.files = false
    fireEvent.click(screen.getByRole('link', { name: 'Go to ratings' }))
    await screen.findByRole('heading', { name: 'Ratings' })
  })

  it('still gets the new release on the next page', async () => {
    open('/profile')
    await screen.findByRole('heading', { name: 'Something went wrong' })
    fireEvent.click(screen.getByRole('link', { name: 'Go to ratings' }))
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
  })
})

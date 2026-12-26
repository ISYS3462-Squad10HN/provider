import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { profileService, type Profile } from '../services/profileService'
import { ProfileScreen } from './ProfileScreen'

vi.mock('@/modules/subscription', () => ({ PartnerNetworkSummary: () => null }))

const sakura: Profile = {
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
const countries = [
  { code: 'JP', name: 'Japan' },
  { code: 'KR', name: 'South Korea' },
]

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })

function signInAs(id: string) {
  useSessionStore.getState().signIn('token', { id, email: `${id}@example.jp`, companyName: id })
}

/** Answers the profile page's requests; `onFieldsSave` runs while the fields PUT is on its way. */
function stubServer(onFieldsSave: () => void = () => {}) {
  const sent: string[] = []
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    sent.push(`${method} ${new URL(url, 'http://x').pathname}`)
    if (url.includes('/auth/countries')) return json(countries)
    if (url.endsWith('/providers/me/country')) return json({ ...sakura, countryCode: 'KR' })
    if (url.endsWith('/providers/me') && method === 'PUT') {
      onFieldsSave()
      return json({ ...sakura, companyName: 'Sakura Stay Namba' })
    }
    return json(sakura)
  })
  vi.stubGlobal('fetch', fetchMock)
  return sent
}

function renderProfile(path = '/profile') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter([{ path: '/profile', element: <ProfileScreen /> }], {
    initialEntries: [path],
  })
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

async function chooseKorea() {
  const country = (await screen.findByLabelText(/Country of residence/)) as HTMLSelectElement
  await waitFor(() => expect(country.disabled).toBe(false))
  fireEvent.change(country, { target: { value: 'KR' } })
}

async function saveAndMove() {
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  await act(async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Save and move' }))
  })
}

// jsdom has no modal dialogs: open and close the <dialog> by its attribute.
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.setAttribute('open', '')
}
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
  this.removeAttribute('open')
}

beforeEach(() => signInAs('p-1'))
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  useSessionStore.getState().signOut()
})

describe('W-09 Save and move: every step acts for the provider the form was opened for', () => {
  const ends = [
    { how: 'the provider signed out', end: () => useSessionStore.getState().signOut() },
    { how: 'another provider signed in', end: () => signInAs('p-2') },
  ]

  for (const { how, end } of ends) {
    it(`does not move the account when ${how} during the fields save`, async () => {
      const sent = stubServer(end)
      renderProfile()
      fireEvent.change(await screen.findByLabelText(/Company name/), {
        target: { value: 'Sakura Stay Namba' },
      })
      await chooseKorea()
      await saveAndMove()

      await waitFor(() => expect(sent).toContain('PUT /api/providers/me'))
      // Let the save finish: the move would be sent right after the fields answer.
      await act(() => new Promise((done) => setTimeout(done, 100)))
      expect(sent.some((r) => r.endsWith('/providers/me/country'))).toBe(false)
    })
  }

  it('moves the account when the same provider is still signed in', async () => {
    const sent = stubServer()
    renderProfile()
    await chooseKorea()
    await saveAndMove()

    await waitFor(() => expect(sent).toContain('PUT /api/providers/me/country'))
  })
})

describe('W-09 Save: a busy server is not shown as a problem with the details', () => {
  for (const status of [429, 503]) {
    it(`asks to try again when the save gets ${status}`, async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string, init?: RequestInit) => {
          if (url.includes('/auth/countries')) return json(countries)
          if (url.endsWith('/providers/me') && init?.method === 'PUT')
            return new Response(JSON.stringify({ message: 'Too many requests' }), {
              status,
              headers: { 'content-type': 'application/json' },
            })
          return json(sakura)
        }),
      )
      renderProfile()
      fireEvent.change(await screen.findByLabelText(/Company name/), {
        target: { value: 'Sakura Stay Namba' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

      expect(await screen.findByText(/busy or not responding/)).toBeTruthy()
      expect(screen.queryByText('Too many requests')).toBeNull()
    })
  }
})

describe('the link to the category', () => {
  it('puts the provider on that field; opening Profile itself doesn’t', async () => {
    stubServer()
    renderProfile('/profile#category')
    const category = await screen.findByLabelText(/Category/)
    expect(document.activeElement).toBe(category)
    cleanup()
    renderProfile()
    await screen.findByLabelText(/Category/)
    expect(document.activeElement).toBe(document.body)
  })
})

describe('a new provider, whose empty fields the account service leaves out', () => {
  const { category: _category, logoUrl: _logoUrl, ...answer } = sakura

  it('opens with nothing changed, and asks for the category', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => json(url.includes('/auth/countries') ? countries : answer)),
    )
    renderProfile()
    expect(((await screen.findByLabelText(/Category/)) as HTMLSelectElement).value).toBe('')
    expect(screen.queryByText('Unsaved changes')).toBeNull()
  })

  it.each([
    ['get', () => profileService.get()],
    ['update', () => profileService.update(sakura, 'p-1')],
    ['uploadLogo', () => profileService.uploadLogo(new File([], 'logo.png'), 'p-1')],
    ['changeCountry', () => profileService.changeCountry('KR', 'p-1')],
  ])('gives null for them in every answer: %s', async (_name, call) => {
    signInAs('p-1')
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json(answer)),
    )
    expect(await call()).toMatchObject({ category: null, logoUrl: null })
  })
})

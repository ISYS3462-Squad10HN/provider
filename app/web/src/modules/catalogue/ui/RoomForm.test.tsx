import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSessionStore } from '@/shared/stores/sessionStore'
import type { Room } from '../services/catalogueService'
import { NewRoomForm, RoomForm } from './RoomForm'

// A room saved before single and twin were split keeps the contract's combined type (PR #145 review).
const legacyRoom: Room = {
  id: 'rm-1',
  branchId: 'br-kyoto',
  branchName: 'Sakura Stay Kyoto',
  name: 'Japanese-style room',
  description: 'Tatami floor and futons.',
  type: 'SINGLE_TWIN_BED',
  count: 8,
  maxGuests: 3,
  nightlyPrice: 15800,
  currency: 'JPY',
  amenities: ['FREE_WIFI'],
  discountPackageId: null,
  onPartnerSites: false,
  photos: [],
}

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })

/** Answers the room form's requests and records what was saved. */
function stubServer() {
  const saved: unknown[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      if (url.includes('/discount-packages')) return json([])
      if (url.includes('/subscriptions/')) return json({ active: false })
      if (url.endsWith('/branches/br-kyoto'))
        return json({ id: 'br-kyoto', name: 'Sakura Stay Kyoto', currency: 'JPY' })
      if (method === 'PUT') {
        const body = JSON.parse(String(init?.body))
        saved.push(body)
        return json({ ...legacyRoom, ...body, photos: [] })
      }
      return json(legacyRoom)
    }),
  )
  return saved
}

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(
    [
      { path: '/branches/:branchId/rooms/new', element: <NewRoomForm /> },
      { path: '/branches/:branchId/rooms/:roomId', element: <RoomForm /> },
    ],
    { initialEntries: [path] },
  )
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

const bedOptions = (select: HTMLElement) =>
  [...(select as HTMLSelectElement).options].map((o) => o.textContent)

beforeEach(() =>
  useSessionStore.getState().signIn('token', {
    id: 'p-1',
    email: 'reception@sakurastay.jp',
    companyName: 'Sakura Stay',
  }),
)
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  useSessionStore.getState().signOut()
})

describe('W-05 a room saved with the combined single/twin type', () => {
  it('opens with that type, and saving another change keeps it', async () => {
    const saved = stubServer()
    renderAt('/branches/br-kyoto/rooms/rm-1')

    const bed = (await screen.findByLabelText(/Bed type/)) as HTMLSelectElement
    expect(bed.value).toBe('SINGLE_TWIN_BED')
    expect(bed.selectedOptions[0].textContent).toBe('Single or twin beds')

    fireEvent.change(screen.getByLabelText(/Room name/), {
      target: { value: 'Japanese-style room with garden' },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    })

    await waitFor(() => expect(saved).toHaveLength(1))
    expect(saved[0]).toMatchObject({
      name: 'Japanese-style room with garden',
      type: 'SINGLE_TWIN_BED',
    })
  })

  it('can be changed to one of the separate types', async () => {
    const saved = stubServer()
    renderAt('/branches/br-kyoto/rooms/rm-1')

    fireEvent.change(await screen.findByLabelText(/Bed type/), { target: { value: 'TWIN_BED' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    })

    await waitFor(() => expect(saved).toHaveLength(1))
    expect(saved[0]).toMatchObject({ type: 'TWIN_BED' })
  })

  it('is not offered for a new room', async () => {
    stubServer()
    renderAt('/branches/br-kyoto/rooms/new')

    expect(bedOptions(await screen.findByLabelText(/Bed type/))).toEqual([
      'Single bed',
      'Twin beds',
      'Double bed',
      'Bunk beds',
    ])
  })
})

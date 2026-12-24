import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PickedImage } from '@/headless/ImageUploader'
import { HttpError } from '@/shared/http/httpClient'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { catalogueService, type Room } from '../services/catalogueService'
import { catalogueKeys, useSaveRoom, type RoomDraft } from './useRoom'

const draft: RoomDraft = {
  name: 'Garden double',
  description: '',
  type: 'DOUBLE_BED',
  count: 2,
  maxGuests: 2,
  nightlyPrice: 12000,
  amenities: [],
  discountPackageId: null,
  onPartnerSites: false,
}
const photo: PickedImage = {
  id: 'new-1',
  name: 'a.jpg',
  previewUrl: 'blob:x',
  description: '',
  file: new File(['x'], 'a.jpg'),
}

let client: QueryClient
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
)
const json = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })

beforeEach(() => {
  client = new QueryClient()
  useSessionStore
    .getState()
    .signIn('token', { id: 'p-1', email: 'p-1@example.jp', companyName: 'Sakura Stay' })
})
afterEach(() => {
  vi.unstubAllGlobals()
  useSessionStore.getState().signOut()
})

describe('useSaveRoom when the session ends during the save', () => {
  it('sends no photo upload or room update after the provider signed out', async () => {
    const fetchMock = vi.fn(async () => {
      useSessionStore.getState().signOut()
      return json({ id: 'rm-1' })
    })
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useSaveRoom('br-1'), { wrapper })

    await act(async () => {
      await result.current.save(draft, [photo]).catch(() => undefined)
    })

    // Only the "add room" request went out; the photos and the final update were not sent.
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]).toEqual([
      expect.stringMatching(/\/branches\/br-1\/rooms$/),
      expect.objectContaining({ method: 'POST' }),
    ])
  })
})

describe('useSaveRoom when another provider signs in during the save', () => {
  const other = { id: 'p-2', email: 'p-2@example.jp', companyName: 'Other Inn' }

  it.each([
    ['another provider signed in', () => useSessionStore.getState().signIn('token-2', other)],
    ['the provider signed out', () => useSessionStore.getState().signOut()],
  ])('doesn’t save the fields after the photos when %s', async (_, change) => {
    const fetchMock = vi.fn(async () => {
      change()
      return json([{ id: 'ph-1', name: 'a.jpg', url: '/a.jpg', description: '' }])
    })
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useSaveRoom('br-1', 'rm-1'), { wrapper })
    await act(async () => {
      await result.current.save(draft, [photo]).catch(() => undefined)
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('keeps nothing of the saved room for the next provider', async () => {
    const saved = { id: 'rm-1', photos: [] }
    const key = catalogueKeys.room('br-1', 'rm-1')
    let change = () => {}
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        change()
        return json(saved)
      }),
    )
    const { result } = renderHook(() => useSaveRoom('br-1', 'rm-1'), { wrapper })
    await act(async () => void (await result.current.save(draft, [])))
    expect(client.getQueryData(key)).toEqual(saved)

    client.clear()
    change = () => useSessionStore.getState().signIn('token-2', other)
    await act(async () => void (await result.current.save(draft, [])))
    expect(client.getQueryData(key)).toBeUndefined()
  })
})

describe('useSaveRoom when a later step fails', () => {
  it('adds a new room and its photos once, however many times Save is pressed', async () => {
    const create = vi
      .spyOn(catalogueService, 'createRoom')
      .mockResolvedValue({ id: 'rm-1' } as Room)
    const upload = vi
      .spyOn(catalogueService, 'uploadPhotos')
      .mockResolvedValue([{ id: 'ph-1', name: 'a.jpg', url: '/a.jpg', description: '' }])
    const update = vi
      .spyOn(catalogueService, 'updateRoom')
      .mockRejectedValueOnce(new HttpError(503, null))
      .mockResolvedValueOnce({ id: 'rm-1', photos: [] } as unknown as Room)
    const { result } = renderHook(() => useSaveRoom('br-1'), { wrapper })

    let failure: Error | undefined
    await act(async () => {
      await result.current.save(draft, [photo]).catch((e: Error) => (failure = e))
    })
    expect(failure?.message).toMatch(/^The room is added, but not everything saved\./)

    await act(async () => {
      await result.current.save(draft, [photo])
    })

    expect(create).toHaveBeenCalledTimes(1)
    expect(upload).toHaveBeenCalledTimes(1)
    expect(update).toHaveBeenCalledTimes(2)
    expect(update.mock.calls[1][2].photos).toEqual([{ id: 'ph-1', description: '' }])
  })
})

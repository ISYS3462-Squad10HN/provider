import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PickedImage } from '@/headless/ImageUploader'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { gardenDouble } from '@/test/catalogue'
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
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  useSessionStore.getState().signOut()
})

describe('useSaveRoom when the session ends during the save', () => {
  it('sends no photo upload after the provider signed out', async () => {
    const fetchMock = vi.fn(async () => {
      useSessionStore.getState().signOut()
      return json(gardenDouble)
    })
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useSaveRoom('br-1', undefined, 'JP'), { wrapper })

    await act(async () => {
      await result.current.save(draft, [photo], []).catch(() => undefined)
    })

    // Only the "add room" request went out; the photos were not sent.
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]).toEqual([
      expect.stringMatching(/\/catalogue\/JP\/branches\/br-1\/rooms$/),
      expect.objectContaining({ method: 'POST' }),
    ])
  })
})

describe('useSaveRoom when another provider signs in during the save', () => {
  const other = { id: 'p-2', email: 'p-2@example.jp', companyName: 'Other Inn' }

  it.each([
    ['another provider signed in', () => useSessionStore.getState().signIn('token-2', other)],
    ['the provider signed out', () => useSessionStore.getState().signOut()],
  ])('doesn’t save the photo order after the upload when %s', async (_, change) => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') return json(gardenDouble)
      if (init?.method === 'GET') return json({ images: [] })
      change()
      return json({ imageId: 'ph-1', url: '/a.jpg', caption: '' })
    })
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useSaveRoom('br-1', 'rm-1', 'JP'), { wrapper })
    await act(async () => {
      await result.current.save(draft, [photo], []).catch(() => undefined)
    })
    // The fields, the current images and the upload. The order must wait for the original provider.
    expect(fetchMock.mock.calls.map(([, init]) => init?.method)).toEqual(['PUT', 'GET', 'POST'])
  })

  it('keeps nothing of the saved room for the next provider', async () => {
    const key = catalogueKeys.room('br-1', 'rm-1')
    let change = () => {}
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        change()
        return json(gardenDouble)
      }),
    )
    const { result } = renderHook(() => useSaveRoom('br-1', 'rm-1', 'JP'), { wrapper })
    await act(async () => void (await result.current.save(draft, [], [])))
    expect(client.getQueryData(key)).toMatchObject({ id: 'rm-1', name: 'Garden double' })

    client.clear()
    change = () => useSessionStore.getState().signIn('token-2', other)
    await act(async () => void (await result.current.save(draft, [], [])))
    expect(client.getQueryData(key)).toBeUndefined()
  })
})

describe('useSaveRoom when a later step fails', () => {
  it('adds a new room and its photos once, however many times Save is pressed', async () => {
    const added = { id: 'rm-1', branchId: 'br-1', photos: [] as Room['photos'] } as Room
    const create = vi.spyOn(catalogueService, 'createRoom').mockResolvedValue(added)
    const update = vi.spyOn(catalogueService, 'updateRoom').mockResolvedValue(added)
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({ images: [] }))
      .mockImplementationOnce(async (_url, init: RequestInit) => {
        const uploadId = (init.body as FormData).get('uploadId')
        return json({ imageId: 'ph-1', url: '/a.jpg', caption: '', uploadId })
      })
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockImplementationOnce(async () => {
        const uploadId = (fetchMock.mock.calls[1][1].body as FormData).get('uploadId')
        return json({ images: [{ imageId: 'ph-1', url: '/a.jpg', caption: '', uploadId }] })
      })
      .mockResolvedValueOnce(json([{ imageId: 'ph-1', url: '/a.jpg', caption: '' }]))
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useSaveRoom('br-1', undefined, 'JP'), { wrapper })

    let failure: Error | undefined
    await act(async () => {
      await result.current.save(draft, [photo], []).catch((e: Error) => (failure = e))
    })
    expect(failure?.message).toMatch(/^The room is added, but its photos aren’t saved\./)

    // What was typed in between is saved too, in the same room.
    await act(async () => {
      await result.current.save({ ...draft, name: 'Garden suite' }, [photo], [])
    })

    expect(create).toHaveBeenCalledTimes(1)
    expect(update).toHaveBeenCalledTimes(1)
    expect(update.mock.calls[0].slice(0, 3)).toEqual([
      'JP',
      'rm-1',
      { ...draft, name: 'Garden suite' },
    ])
    expect(fetchMock.mock.calls.map(([, init]) => init.method)).toEqual([
      'GET',
      'POST',
      'PUT',
      'GET',
      'PUT',
    ])
    expect(JSON.parse(fetchMock.mock.calls[4][1].body)).toEqual([{ imageId: 'ph-1', caption: '' }])
  })
})

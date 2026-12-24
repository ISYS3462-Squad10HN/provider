import { afterEach, expect, it, vi } from 'vitest'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { saveRoomMedia } from './roomMediaService'

const room = '/api/catalogue/JP/rooms/room%2B1'
const path = `${room}/images`
const cover = { imageId: 'cover', url: '/old-cover.jpg', caption: 'Old cover' }
const removed = { imageId: 'old+id', url: '/old.jpg', caption: null }
const added = { imageId: 'new-id', url: '/new.jpg', caption: 'New caption' }
const concurrent = { imageId: 'other', url: '/other.jpg', caption: 'Other edit' }

afterEach(() => {
  vi.unstubAllGlobals()
  useSessionStore.getState().signOut()
})

it('uses the Catalogue media contract and resumes after a failed order without repeating upload or delete', async () => {
  useSessionStore
    .getState()
    .signIn('token', { id: 'provider', companyName: 'Provider', email: 'p@example.test' })
  const file = new File(['image'], 'new.jpg', { type: 'image/jpeg' })
  const uploaded = new Map<File, string>()
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ images: [cover, removed, concurrent] }))
    .mockResolvedValueOnce(Response.json(added, { status: 201 }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(Response.json({ detail: 'Try again' }, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ images: [cover, concurrent, added] }))
    .mockResolvedValueOnce(
      Response.json([added, { ...cover, caption: 'Updated cover' }, concurrent]),
    )
  vi.stubGlobal('fetch', fetch)
  const draft = {
    country: 'JP' as const,
    roomId: 'room+1',
    providerId: 'provider',
    original: [
      { id: cover.imageId, url: cover.url, name: 'Cover', description: 'Old cover' },
      { id: removed.imageId, url: removed.url, name: 'Old image', description: '' },
    ],
    selected: [
      { id: 'draft', file, previewUrl: '/preview', name: file.name, description: ' New caption ' },
      { id: cover.imageId, previewUrl: cover.url, name: 'Cover', description: 'Updated cover' },
    ],
    uploaded,
  }

  await expect(saveRoomMedia(draft)).rejects.toMatchObject({ status: 503 })
  await expect(saveRoomMedia(draft)).resolves.toEqual([
    { id: 'new-id', url: '/new.jpg', name: 'new.jpg', description: 'New caption' },
    { id: 'cover', url: '/old-cover.jpg', name: 'Cover', description: 'Updated cover' },
    { id: 'other', url: '/other.jpg', name: 'Photo 3', description: 'Other edit' },
  ])
  expect(fetch.mock.calls.map(([url, init]) => [url, init.method])).toEqual([
    [room, 'GET'],
    [path, 'POST'],
    [`${path}/old%2Bid`, 'DELETE'],
    [path, 'PUT'],
    [room, 'GET'],
    [path, 'PUT'],
  ])
  const upload = fetch.mock.calls[1][1]
  expect(upload.body.get('file').name).toBe('new.jpg')
  expect(upload.body.get('caption')).toBe('New caption')
  expect(new Headers(upload.headers).has('Content-Type')).toBe(false)
  expect(JSON.parse(fetch.mock.calls[5][1].body)).toEqual([
    { imageId: 'new-id', caption: 'New caption' },
    { imageId: 'cover', caption: 'Updated cover' },
    { imageId: 'other', caption: 'Other edit' },
  ])
})

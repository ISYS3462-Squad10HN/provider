import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { ROOM_PHOTO_UPLOAD_CHANGED, saveRoomMedia, type RoomPhotoUpload } from './roomMediaService'

const room = '/api/catalogue/JP/rooms/room%2B1'
const path = `${room}/images`
const cover = { imageId: 'cover', url: '/old-cover.jpg', caption: 'Old cover' }
const removed = { imageId: 'old+id', url: '/old.jpg', caption: null }
const uploadId = '12345678-1234-4234-8234-123456789012'
const added = { imageId: 'new-id', url: '/new.jpg', caption: 'New caption', uploadId }
const concurrent = { imageId: 'other', url: '/other.jpg', caption: 'Other edit' }

beforeEach(() => {
  useSessionStore
    .getState()
    .signIn('token', { id: 'provider', companyName: 'Provider', email: 'p@example.test' })
  vi.spyOn(crypto, 'randomUUID').mockReturnValue(uploadId)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  useSessionStore.getState().signOut()
})

it('uses the Catalogue media contract and resumes after a failed order without repeating upload or delete', async () => {
  const file = new File(['image'], 'new.jpg', { type: 'image/jpeg' })
  const uploads = new Map<File, RoomPhotoUpload>()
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
    uploads,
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
  expect(upload.body.get('uploadId')).toBe(uploadId)
  expect(new Headers(upload.headers).has('Content-Type')).toBe(false)
  expect(JSON.parse(fetch.mock.calls[5][1].body)).toEqual([
    { imageId: 'new-id', caption: 'New caption' },
    { imageId: 'cover', caption: 'Updated cover' },
    { imageId: 'other', caption: 'Other edit' },
  ])
})

it('reconciles an atomic replacement after the committed response is lost at the ten-photo limit', async () => {
  const existing = Array.from({ length: 10 }, (_, index) => ({
    imageId: `image-${index}`,
    url: `/photo-${index}.jpg`,
    caption: null,
  }))
  const rest = existing.slice(1)
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ images: existing }))
    .mockRejectedValueOnce(new TypeError('Upload response lost'))
    .mockResolvedValueOnce(Response.json({ images: [added, ...rest] }))
    .mockResolvedValueOnce(Response.json([...rest, added]))
  vi.stubGlobal('fetch', fetch)

  const original = existing.map((entry) => ({
    id: entry.imageId,
    url: entry.url,
    name: entry.imageId,
    description: '',
  }))
  const draft = {
    country: 'JP' as const,
    roomId: 'room+1',
    providerId: 'provider',
    original,
    selected: [
      ...original.slice(1).map((entry) => ({ ...entry, previewUrl: entry.url })),
      {
        id: 'new-file',
        name: 'new.jpg',
        previewUrl: '/preview',
        description: 'New caption',
        file: new File(['new'], 'new.jpg', { type: 'image/jpeg' }),
      },
    ],
    uploads: new Map<File, RoomPhotoUpload>(),
  }

  await expect(saveRoomMedia(draft)).rejects.toThrow('Upload response lost')
  const saved = await saveRoomMedia(draft)
  expect(saved).toHaveLength(10)
  expect(saved.map(({ id }) => id)).toEqual([...rest.map(({ imageId }) => imageId), 'new-id'])
  expect(fetch.mock.calls.map(([url, init]) => [url, init.method])).toEqual([
    [room, 'GET'],
    [path, 'POST'],
    [room, 'GET'],
    [path, 'PUT'],
  ])
  const upload = fetch.mock.calls[1][1].body
  expect(upload.get('uploadId')).toBe(uploadId)
  expect(upload.get('replacesImageId')).toBe(existing[0].imageId)
  expect(JSON.parse(fetch.mock.calls[3][1].body)).toHaveLength(10)
})

it('reuses the same upload ID when a failed upload has not reached Catalogue', async () => {
  const file = new File(['new'], 'new.jpg', { type: 'image/jpeg' })
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ images: [] }))
    .mockRejectedValueOnce(new TypeError('Upload request lost'))
    .mockResolvedValueOnce(Response.json({ images: [] }))
    .mockResolvedValueOnce(Response.json(added, { status: 201 }))
    .mockResolvedValueOnce(Response.json([added]))
  vi.stubGlobal('fetch', fetch)
  const draft = {
    country: 'JP' as const,
    roomId: 'room+1',
    providerId: 'provider',
    original: [],
    selected: [{ id: 'draft', file, previewUrl: '/preview', name: file.name, description: '' }],
    uploads: new Map<File, RoomPhotoUpload>(),
  }

  await expect(saveRoomMedia(draft)).rejects.toThrow('Upload request lost')
  await expect(saveRoomMedia(draft)).resolves.toHaveLength(1)
  expect(fetch.mock.calls[1][1].body.get('uploadId')).toBe(uploadId)
  expect(fetch.mock.calls[3][1].body.get('uploadId')).toBe(uploadId)
  expect(crypto.randomUUID).toHaveBeenCalledTimes(1)
})

it.each([
  {
    change: 'the original replacement was removed',
    count: 10,
    removeFromDraft: true,
    latest: (photos: (typeof cover)[]) => photos.slice(1),
    firstReplacement: 'image-0',
    nextReplacement: null,
  },
  {
    change: 'another editor filled the last slot',
    count: 9,
    removeFromDraft: true,
    latest: (photos: (typeof cover)[]) => [...photos, concurrent],
    firstReplacement: null,
    nextReplacement: 'image-0',
  },
  {
    change: 'the earlier upload committed and its photo was removed',
    count: 9,
    removeFromDraft: false,
    latest: (photos: (typeof cover)[]) => photos,
    firstReplacement: null,
    nextReplacement: null,
  },
])('retries with a fresh upload plan when $change', async (scenario) => {
  const nextId = '12345678-1234-4234-8234-123456789013'
  vi.mocked(crypto.randomUUID).mockReturnValueOnce(uploadId).mockReturnValueOnce(nextId)
  const existing = Array.from({ length: scenario.count }, (_, index) => ({
    imageId: `image-${index}`,
    url: `/photo-${index}.jpg`,
    caption: '',
  }))
  const latest = scenario.latest(existing)
  const saved = { ...added, uploadId: nextId }
  const recovered = [...latest.filter((image) => image.imageId !== scenario.nextReplacement), saved]
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ images: existing }))
    .mockRejectedValueOnce(new TypeError('Previous upload response lost'))
    .mockResolvedValueOnce(Response.json({ images: latest }))
    .mockResolvedValueOnce(Response.json({ code: ROOM_PHOTO_UPLOAD_CHANGED }, { status: 409 }))
    .mockResolvedValueOnce(Response.json({ images: latest }))
    .mockResolvedValueOnce(Response.json(saved, { status: 201 }))
    .mockResolvedValueOnce(Response.json(recovered))
  vi.stubGlobal('fetch', fetch)
  const original = existing.map(({ imageId, url, caption }) => ({
    id: imageId,
    name: imageId,
    url,
    description: caption,
  }))
  const draft = {
    country: 'JP' as const,
    roomId: 'room+1',
    providerId: 'provider',
    original,
    selected: [
      ...original
        .slice(scenario.removeFromDraft ? 1 : 0)
        .map((item) => ({ ...item, previewUrl: item.url })),
      {
        id: 'draft',
        name: 'new.jpg',
        previewUrl: '/preview',
        description: 'New caption',
        file: new File(['new'], 'new.jpg', { type: 'image/jpeg' }),
      },
    ],
    uploads: new Map<File, RoomPhotoUpload>(),
  }

  await expect(saveRoomMedia(draft)).rejects.toThrow('Previous upload response lost')
  const photos = await saveRoomMedia(draft)
  expect(photos.map(({ id }) => id)).toEqual(recovered.map(({ imageId }) => imageId))
  expect(fetch.mock.calls.map(([, request]) => request.method)).toEqual([
    'GET',
    'POST',
    'GET',
    'POST',
    'GET',
    'POST',
    'PUT',
  ])
  const forms = [1, 3, 5].map((index) => fetch.mock.calls[index][1].body as FormData)
  expect(forms.map((form) => [form.get('uploadId'), form.get('replacesImageId')])).toEqual([
    [uploadId, scenario.firstReplacement],
    [uploadId, scenario.firstReplacement],
    [nextId, scenario.nextReplacement],
  ])
  expect(JSON.parse(fetch.mock.calls[6][1].body)).toHaveLength(recovered.length)
})

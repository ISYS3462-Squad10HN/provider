import type { PickedImage } from '@/headless/ImageUploader'
import { urls } from '@/shared/config/urls'
import { HttpError, httpClient } from '@/shared/http/httpClient'
import type { CountryCode, RoomPhoto } from './catalogueService'

export const ROOM_PHOTO_LIMIT = 10
export const ROOM_PHOTO_UPLOAD_CHANGED = 'ROOM_PHOTO_UPLOAD_CHANGED'

interface CatalogueImage {
  imageId: string
  url: string
  caption: string | null
  uploadId?: string
}

export interface RoomPhotoUpload {
  uploadId: string
  replacesImageId?: string
}

interface SavedRoomMedia {
  country: CountryCode
  roomId: string
  providerId: string | null
  original: RoomPhoto[]
  selected: PickedImage[]
  uploads: Map<File, RoomPhotoUpload>
}

export function saveRoomMedia(draft: SavedRoomMedia): Promise<RoomPhoto[]> {
  return saveRoomMediaAttempt(draft, true)
}

async function saveRoomMediaAttempt(
  draft: SavedRoomMedia,
  mayRetry: boolean,
): Promise<RoomPhoto[]> {
  const { country, roomId, providerId, original, selected, uploads } = draft
  const roomPath = urls.catalogue.room(country, roomId)
  const imagesPath = `${roomPath}/images`
  const options = { asProvider: providerId }
  const { images } = await httpClient.get<{ images: CatalogueImage[] }>(roomPath, options)
  const remaining = new Map(images.map((image) => [image.imageId, image]))
  const byUpload = new Map(
    images.flatMap((image) => (image.uploadId ? [[image.uploadId, image]] : [])),
  )
  const previousCaptions = new Map(original.map(({ id, description }) => [id, description.trim()]))
  const retained = new Map<string, { name: string; caption: string }>()
  const selectedIds = new Set<string>()
  const reservedReplacements = new Set<string>()
  for (const image of selected) {
    if (!image.file) {
      if (!remaining.has(image.id)) {
        throw new HttpError(409, {
          detail: 'A selected photo was removed. Reload before editing the photos.',
        })
      }
      selectedIds.add(image.id)
      continue
    }
    const attempt = uploads.get(image.file)
    const saved = attempt && byUpload.get(attempt.uploadId)
    if (saved) selectedIds.add(saved.imageId)
    else if (attempt?.replacesImageId) reservedReplacements.add(attempt.replacesImageId)
  }

  const managed = new Set(previousCaptions.keys())
  for (const attempt of uploads.values()) {
    const saved = byUpload.get(attempt.uploadId)
    if (saved) managed.add(saved.imageId)
  }
  const removed = [...remaining.keys()].filter((id) => managed.has(id) && !selectedIds.has(id))

  for (const image of selected) {
    const caption = image.description.trim()
    if (!image.file) {
      retained.set(image.id, {
        name: image.name,
        caption:
          previousCaptions.get(image.id) === caption
            ? (remaining.get(image.id)?.caption ?? '')
            : caption,
      })
      continue
    }

    const file = image.file
    let attempt = uploads.get(file)
    // A committed upload carries its ID in the room response even when the POST response was lost.
    let saved = attempt && byUpload.get(attempt.uploadId)
    if (!saved) {
      if (!attempt) {
        const replacesImageId =
          remaining.size >= ROOM_PHOTO_LIMIT
            ? removed.find((id) => remaining.has(id) && !reservedReplacements.has(id))
            : undefined
        if (remaining.size >= ROOM_PHOTO_LIMIT && !replacesImageId) {
          throw new HttpError(409, {
            detail: 'A room can have at most 10 photos. Reload to see the latest photos.',
          })
        }
        attempt = { uploadId: crypto.randomUUID(), replacesImageId }
        uploads.set(file, attempt)
      }
      const body = new FormData()
      body.set('file', file)
      body.set('caption', caption)
      body.set('uploadId', attempt.uploadId)
      if (attempt.replacesImageId) body.set('replacesImageId', attempt.replacesImageId)
      try {
        saved = await httpClient.post<CatalogueImage>(imagesPath, body, options)
      } catch (error) {
        // Replay an ambiguous request with its original ID. Only the owner's explicit rejection
        // lets us choose a different replacement after rereading the room.
        if (
          mayRetry &&
          error instanceof HttpError &&
          error.status === 409 &&
          (error.body as { code?: string } | null | undefined)?.code === ROOM_PHOTO_UPLOAD_CHANGED
        ) {
          uploads.delete(file)
          return saveRoomMediaAttempt(draft, false)
        }
        throw error
      }
      if (attempt.replacesImageId) remaining.delete(attempt.replacesImageId)
      remaining.set(saved.imageId, saved)
    }
    retained.set(saved.imageId, { name: image.name, caption })
  }

  for (const id of removed) {
    if (remaining.has(id) && !retained.has(id)) {
      await httpClient.delete<void>(`${imagesPath}/${encodeURIComponent(id)}`, options)
      remaining.delete(id)
    }
  }

  const order = [...retained].map(([imageId, { caption }]) => ({ imageId, caption }))
  for (const image of remaining.values()) {
    if (!retained.has(image.imageId))
      order.push({ imageId: image.imageId, caption: image.caption ?? '' })
  }
  const saved = await httpClient.put<CatalogueImage[]>(imagesPath, order, options)
  return saved.map(({ imageId, url, caption }, index) => ({
    id: imageId,
    url,
    name: retained.get(imageId)?.name ?? `Photo ${index + 1}`,
    description: caption ?? '',
  }))
}

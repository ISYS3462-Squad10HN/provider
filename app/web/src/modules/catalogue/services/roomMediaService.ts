import type { PickedImage } from '@/headless/ImageUploader'
import { urls } from '@/shared/config/urls'
import { HttpError, httpClient } from '@/shared/http/httpClient'
import type { CountryCode, RoomPhoto } from './catalogueService'

interface CatalogueImage {
  imageId: string
  url: string
  caption: string | null
}

interface SavedRoomMedia {
  country: CountryCode
  roomId: string
  providerId: string | null
  original: RoomPhoto[]
  selected: PickedImage[]
  uploaded: Map<File, string>
}

export async function saveRoomMedia({
  country,
  roomId,
  providerId,
  original,
  selected,
  uploaded,
}: SavedRoomMedia): Promise<RoomPhoto[]> {
  const roomPath = urls.rooms.catalogueRoom(country, roomId)
  const imagesPath = `${roomPath}/images`
  const options = { asProvider: providerId }
  // The order endpoint requires all current images. A fresh read also makes a completed delete safe to retry.
  const { images } = await httpClient.get<{ images: CatalogueImage[] }>(roomPath, options)
  const remaining = new Map(images.map((image) => [image.imageId, image]))
  const retained = new Map<string, { name: string; caption: string }>()
  const previousCaptions = new Map(original.map(({ id, description }) => [id, description.trim()]))

  for (const image of selected) {
    let id = image.id
    if (image.file) {
      const file = image.file
      const uploadedId = uploaded.get(file)
      if (uploadedId && remaining.has(uploadedId)) {
        id = uploadedId
      } else {
        const body = new FormData()
        body.set('file', file)
        body.set('caption', image.description.trim())
        const saved = await httpClient.post<CatalogueImage>(imagesPath, body, options)
        id = saved.imageId
        uploaded.set(file, id)
        remaining.set(id, saved)
      }
    } else if (!remaining.has(id)) {
      throw new HttpError(409, {
        detail: 'A selected photo was removed. Reload before editing the photos.',
      })
    }
    const editedCaption = image.description.trim()
    const caption =
      previousCaptions.get(id) === editedCaption
        ? (remaining.get(id)?.caption ?? '')
        : editedCaption
    retained.set(id, { name: image.name, caption })
  }

  const managed = new Set([...original.map(({ id }) => id), ...uploaded.values()])
  for (const id of remaining.keys()) {
    if (!retained.has(id) && managed.has(id)) {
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

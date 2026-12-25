import { useRef } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { PickedImage } from '@/headless/ImageUploader'
import { HttpError, signedInProviderId } from '@/shared/http/httpClient'
import { isTemporary } from '@/shared/http/temporary'
import { useActivePackages } from '@/modules/discounts'
import { usePartnerNetwork } from '@/modules/subscription'
import {
  catalogueService,
  type CountryCode,
  type Room,
  type RoomPhoto,
  type RoomUpdate,
} from '../services/catalogueService'
import { saveRoomMedia, type RoomPhotoUpload } from '../services/roomMediaService'
import { branchKeys } from './useBranches'

export const catalogueKeys = {
  room: (branchId: string, roomId: string) => ['catalogue', 'room', branchId, roomId] as const,
}

/** What the room form offers besides the room itself: discount packages and the partner switch. */
export function useRoomOptions() {
  // Packages belong to the discounts module (W-07); the room form only picks one.
  const packages = useActivePackages()
  const partnerNetwork = usePartnerNetwork()
  return {
    packages: packages.data ?? [],
    partnerNetworkActive: partnerNetwork.data?.active ?? false,
  }
}

/** The room being edited, plus what the form needs around it. */
export function useRoomForm(branchId: string, roomId: string) {
  const room = useQuery({
    queryKey: catalogueKeys.room(branchId, roomId),
    queryFn: () => catalogueService.room(branchId, roomId),
  })
  return { room, ...useRoomOptions() }
}

export type RoomDraft = Omit<RoomUpdate, 'photos'>

function saveMessage(error: unknown) {
  if (error instanceof HttpError) {
    if (error.status === 409)
      return error.message === 'Request failed with status 409'
        ? 'Someone else changed this room. Reload the page to see their changes.'
        : error.message
    if (error.status === 413) return 'A photo is too large. Each photo can be up to 5 MB.'
    if (isTemporary(error))
      return 'The room service is not responding. Your changes are still here; try again.'
    return error.message
  }
  return 'Could not reach the server. Your changes are still here; check your connection and try again.'
}

/**
 * Uploads new photos, then saves the fields and the photo order in one call. `uploaded` remembers the photos
 * already on the server (file → photo id), so trying again after a failed last step doesn't upload them twice.
 */
async function saveFieldsAndPhotos(
  branchId: string,
  roomId: string,
  draft: RoomDraft,
  photos: PickedImage[],
  providerId: string | null,
  uploaded: Map<File, string>,
) {
  const newFiles = photos.map((p) => p.file).filter((f): f is File => !!f && !uploaded.has(f))
  if (newFiles.length) {
    const saved = await catalogueService.uploadPhotos(branchId, roomId, newFiles, providerId)
    newFiles.forEach((file, i) => uploaded.set(file, saved[i].id))
  }
  const ordered = photos.map((p) => ({
    id: p.file ? uploaded.get(p.file)! : p.id,
    description: p.description.trim(),
  }))
  return catalogueService.updateRoom(branchId, roomId, { ...draft, photos: ordered }, providerId)
}

/**
 * Saves the room form. With no `roomId` it first adds the room to the branch (W-05 new),
 * because photos can only be uploaded to a room that exists. Steps that already went through are kept: when a
 * later step fails, Save again continues with the same room and photos instead of adding them a second time.
 */
export function useSaveRoom(branchId: string, roomId?: string, country?: CountryCode) {
  const queryClient = useQueryClient()
  const createdId = useRef<string | null>(null)
  const uploaded = useRef(new Map<File, string>())
  const photoUploads = useRef(new Map<File, RoomPhotoUpload>())
  const mutation = useMutation({
    // Each step acts for the provider who pressed Save; nothing more is sent once they are signed out.
    mutationFn: async ({
      draft,
      photos,
      original,
      providerId,
    }: {
      draft: RoomDraft
      photos: PickedImage[]
      original: RoomPhoto[]
      providerId: string | null
    }) => {
      const id =
        roomId ??
        createdId.current ??
        (createdId.current = (await catalogueService.createRoom(branchId, draft, providerId)).id)
      if (country && import.meta.env.VITE_MOCK_API !== 'true') {
        const room = await catalogueService.updateRoom(branchId, id, draft, providerId)
        const unchanged =
          photos.length === original.length &&
          photos.every(
            (photo, index) =>
              !photo.file &&
              photo.id === original[index].id &&
              photo.description.trim() === original[index].description.trim(),
          )
        if (unchanged && photoUploads.current.size === 0) return room
        const saved = await saveRoomMedia({
          country,
          roomId: id,
          providerId,
          original,
          selected: photos,
          uploads: photoUploads.current,
        })
        photoUploads.current.clear()
        return { ...room, photos: saved }
      }
      return saveFieldsAndPhotos(branchId, id, draft, photos, providerId, uploaded.current)
    },
    onSuccess: (room: Room, { providerId }) => {
      if (signedInProviderId() !== providerId) return
      queryClient.setQueryData(catalogueKeys.room(branchId, room.id), room)
      void queryClient.invalidateQueries({ queryKey: branchKeys.all })
    },
  })

  return {
    save: async (draft: RoomDraft, photos: PickedImage[], original: RoomPhoto[] = []) => {
      try {
        return await mutation.mutateAsync({
          draft,
          photos,
          original,
          providerId: signedInProviderId(),
        })
      } catch (e) {
        // A new room that got added before a later step failed: say so, so Save again doesn't look risky.
        if (!roomId && createdId.current)
          throw new Error(`The room is added, but not everything saved. ${saveMessage(e)}`)
        throw new Error(saveMessage(e))
      }
    },
    saving: mutation.isPending,
  }
}

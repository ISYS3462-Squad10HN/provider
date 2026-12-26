import { useRef } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { PickedImage } from '@/headless/ImageUploader'
import { HttpError, signedInProviderId } from '@/shared/http/httpClient'
import { usePackageSummaries } from '@/modules/discounts'
import { usePartnerNetwork } from '@/modules/subscription'
import {
  catalogueService,
  type CountryCode,
  type Room,
  type RoomInput,
  type RoomPhoto,
} from '../services/catalogueService'
import { saveRoomMedia, type RoomPhotoUpload } from '../services/roomMediaService'
import { refusalMessage } from './refusal'
import { branchKeys, useBranch } from './useBranches'

export const catalogueKeys = {
  room: (branchId: string, roomId: string) => ['catalogue', 'room', branchId, roomId] as const,
}

/** What the room form offers besides the room itself: discount packages and the partner switch. */
export function useRoomOptions(country: CountryCode | undefined) {
  // Packages belong to the discounts module (W-07); the room form only picks one, from the branch's country.
  const packages = usePackageSummaries(country)
  const partnerNetwork = usePartnerNetwork()
  return {
    packages: packages.data ?? [],
    /** Undefined until the subscription service has answered (or when it can't): not the same as "no". */
    partnerNetworkActive: partnerNetwork.data?.active,
  }
}

/** The room being edited, plus what the form needs around it. */
export function useRoomForm(branchId: string, roomId: string) {
  // The branch says which country to ask for the room in.
  const branch = useBranch(branchId)
  const room = useQuery({
    queryKey: catalogueKeys.room(branchId, roomId),
    queryFn: () => catalogueService.room(branch.data!.countryCode, roomId),
    enabled: branch.data !== undefined,
  })
  return { branch, room, ...useRoomOptions(branch.data?.countryCode) }
}

export type RoomDraft = RoomInput

/** The room's fields are on the server, but the photo step after them failed. */
class PhotosNotSaved extends Error {
  readonly room: Room
  constructor(room: Room, cause: unknown) {
    super('Photos not saved', { cause })
    this.room = room
  }
}

/**
 * Saves the room form: the fields first, then the photos, which can only be added to a room that exists. With no
 * `roomId` it adds the room to the branch (W-05 new). Steps that already went through are kept: when a later step
 * fails, Save again continues with the same room and photos instead of adding them a second time.
 */
export function useSaveRoom(branchId: string, roomId: string | undefined, country: CountryCode) {
  const queryClient = useQueryClient()
  const createdId = useRef<string | null>(null)
  const uploads = useRef(new Map<File, RoomPhotoUpload>())
  const keep = (room: Room, providerId: string | null) => {
    if (signedInProviderId() !== providerId) return
    queryClient.setQueryData(catalogueKeys.room(branchId, room.id), room)
    void queryClient.invalidateQueries({ queryKey: branchKeys.all })
  }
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
      const id = roomId ?? createdId.current
      const room = id
        ? await catalogueService.updateRoom(country, id, draft, providerId)
        : await catalogueService.createRoom(country, branchId, draft, providerId)
      if (!roomId) createdId.current = room.id
      try {
        const unchanged =
          photos.length === original.length &&
          photos.every(
            (photo, index) =>
              !photo.file &&
              photo.id === original[index].id &&
              photo.description.trim() === original[index].description.trim(),
          )
        if (unchanged && uploads.current.size === 0) return room
        const saved = await saveRoomMedia({
          country,
          roomId: room.id,
          providerId,
          original,
          selected: photos,
          uploads: uploads.current,
        })
        uploads.current.clear()
        return { ...room, photos: saved }
      } catch (error) {
        throw new PhotosNotSaved(room, error)
      }
    },
    onSuccess: (room, { providerId }) => keep(room, providerId),
    onError: (error, { providerId }) => {
      if (error instanceof PhotosNotSaved) keep(error.room, providerId)
    },
  })

  return {
    save: async (draft: RoomDraft, photos: PickedImage[], original: RoomPhoto[]) => {
      try {
        return await mutation.mutateAsync({
          draft,
          photos,
          original,
          providerId: signedInProviderId(),
        })
      } catch (e) {
        if (e instanceof PhotosNotSaved) {
          // Say what is already saved, so Save again doesn't look risky.
          const saved = roomId
            ? 'Your other changes are saved, but the photos aren’t.'
            : 'The room is added, but its photos aren’t saved.'
          const detail =
            e.cause instanceof HttpError && e.cause.status === 409
              ? 'The photos changed while you were saving. Try again, or reload to see the current photos.'
              : refusalMessage(e.cause, 'room')
          throw new Error(`${saved} ${detail}`)
        }
        // The HttpError rides along so the form can place field errors; the message is plain words.
        throw new Error(refusalMessage(e, 'room'), { cause: e })
      }
    },
    saving: mutation.isPending,
  }
}

import { useRef } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { PickedImage } from '@/headless/ImageUploader'
import { signedInProviderId } from '@/shared/http/httpClient'
import { usePackageSummaries } from '@/modules/discounts'
import { usePartnerNetwork } from '@/modules/subscription'
import {
  catalogueService,
  type CountryCode,
  type Room,
  type RoomInput,
} from '../services/catalogueService'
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
 * Uploads the new photos, then saves the order and descriptions, when anything about the photos changed. `uploaded`
 * remembers the photos already on the server (file → photo id), so trying again doesn't upload them twice.
 */
async function savePhotos(
  room: Room,
  photos: PickedImage[],
  providerId: string | null,
  uploaded: Map<File, string>,
) {
  const state = (list: { id: string; description: string }[]) =>
    JSON.stringify(list.map((p) => [p.id, p.description.trim()]))
  if (!photos.some((p) => p.file) && state(photos) === state(room.photos)) return room.photos

  const newFiles = photos.map((p) => p.file).filter((f): f is File => !!f && !uploaded.has(f))
  if (newFiles.length) {
    const saved = await catalogueService.uploadPhotos(room.branchId, room.id, newFiles, providerId)
    newFiles.forEach((file, i) => uploaded.set(file, saved[i].id))
  }
  const ordered = photos.map((p) => ({
    id: p.file ? uploaded.get(p.file)! : p.id,
    description: p.description.trim(),
  }))
  return catalogueService.savePhotoOrder(room.branchId, room.id, ordered, providerId)
}

/**
 * Saves the room form: the fields first, then the photos, which can only be added to a room that exists. With no
 * `roomId` it adds the room to the branch (W-05 new). Steps that already went through are kept: when a later step
 * fails, Save again continues with the same room and photos instead of adding them a second time.
 */
export function useSaveRoom(branchId: string, roomId: string | undefined, country: CountryCode) {
  const queryClient = useQueryClient()
  const createdId = useRef<string | null>(null)
  const uploaded = useRef(new Map<File, string>())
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
      providerId,
    }: {
      draft: RoomDraft
      photos: PickedImage[]
      providerId: string | null
    }) => {
      const id = roomId ?? createdId.current
      const room = id
        ? await catalogueService.updateRoom(country, id, draft, providerId)
        : await catalogueService.createRoom(country, branchId, draft, providerId)
      if (!roomId) createdId.current = room.id
      try {
        return { ...room, photos: await savePhotos(room, photos, providerId, uploaded.current) }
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
    save: async (draft: RoomDraft, photos: PickedImage[]) => {
      try {
        return await mutation.mutateAsync({ draft, photos, providerId: signedInProviderId() })
      } catch (e) {
        if (e instanceof PhotosNotSaved) {
          // Say what is already saved, so Save again doesn't look risky.
          const saved = roomId
            ? 'Your other changes are saved, but the photos aren’t.'
            : 'The room is added, but its photos aren’t saved.'
          throw new Error(`${saved} ${refusalMessage(e.cause, 'room')}`)
        }
        // The HttpError rides along so the form can place field errors; the message is plain words.
        throw new Error(refusalMessage(e, 'room'), { cause: e })
      }
    },
    saving: mutation.isPending,
  }
}

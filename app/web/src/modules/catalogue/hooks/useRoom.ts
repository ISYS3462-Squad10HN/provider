import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { PickedImage } from '@/headless/ImageUploader'
import { HttpError } from '@/shared/http/httpClient'
import { usePartnerNetwork } from '@/modules/subscription'
import { catalogueService, type RoomUpdate } from '../services/catalogueService'

export const catalogueKeys = {
  room: (branchId: string, roomId: string) => ['catalogue', 'room', branchId, roomId] as const,
  discountPackages: ['discounts', 'packages'] as const,
}

/** The room being edited, plus what the form needs around it. */
export function useRoomForm(branchId: string, roomId: string) {
  const room = useQuery({
    queryKey: catalogueKeys.room(branchId, roomId),
    queryFn: () => catalogueService.room(branchId, roomId),
  })
  const packages = useQuery({
    queryKey: catalogueKeys.discountPackages,
    queryFn: catalogueService.discountPackages,
  })
  const partnerNetwork = usePartnerNetwork()
  return {
    room,
    packages: packages.data ?? [],
    partnerNetworkActive: partnerNetwork.data?.active ?? false,
  }
}

export type RoomDraft = Omit<RoomUpdate, 'photos'>

function saveMessage(error: unknown) {
  if (error instanceof HttpError) {
    if (error.status === 409)
      return 'Someone else changed this room. Reload the page to see their changes.'
    if (error.status === 413) return 'A photo is too large. Each photo can be up to 5 MB.'
    if (error.status >= 500)
      return 'The room service is not responding. Your changes are still here; try again.'
    return error.message
  }
  return 'Could not reach the server. Your changes are still here; check your connection and try again.'
}

/** Uploads new photos first, then saves the fields and the photo order in one call. */
export function useSaveRoom(branchId: string, roomId: string) {
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationFn: async ({ draft, photos }: { draft: RoomDraft; photos: PickedImage[] }) => {
      const newFiles = photos.filter((p) => p.file).map((p) => p.file!)
      const uploaded = newFiles.length
        ? await catalogueService.uploadPhotos(branchId, roomId, newFiles)
        : []
      let next = 0
      const ordered = photos.map((p) => ({
        id: p.file ? uploaded[next++].id : p.id,
        description: p.description.trim(),
      }))
      return catalogueService.updateRoom(branchId, roomId, { ...draft, photos: ordered })
    },
    onSuccess: (room) => queryClient.setQueryData(catalogueKeys.room(branchId, roomId), room),
  })

  return {
    save: async (draft: RoomDraft, photos: PickedImage[]) => {
      try {
        return await mutation.mutateAsync({ draft, photos })
      } catch (e) {
        throw new Error(saveMessage(e))
      }
    },
    saving: mutation.isPending,
  }
}

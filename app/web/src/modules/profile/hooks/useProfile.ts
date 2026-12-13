import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fieldErrors, HttpError } from '@/shared/http/httpClient'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { profileService, type Profile, type ProfileUpdate } from '../services/profileService'
import { shrinkLogo } from './shrinkLogo'

export const profileKeys = {
  me: ['profile', 'me'] as const,
  countries: ['profile', 'countries'] as const,
}

export function useProfile() {
  return useQuery({ queryKey: profileKeys.me, queryFn: profileService.get })
}

/** The saved logo for the account circle in the top bar; null while loading or when there is none. */
export function useProfileLogo() {
  return (
    useQuery({ queryKey: profileKeys.me, queryFn: profileService.get, select: (p) => p.logoUrl })
      .data ?? null
  )
}

/** Country of residence choices; the list rarely changes, so it is kept for the session. */
export function useCountries() {
  return useQuery({
    queryKey: profileKeys.countries,
    queryFn: profileService.countries,
    staleTime: Infinity,
  })
}

function saveMessage(error: unknown) {
  if (error instanceof HttpError) {
    if (error.status === 413) return 'The logo is too large. It can be up to 5 MB.'
    if (error.status >= 500)
      return 'The account service is not responding. Your changes are still here; try again.'
    return error.message
  }
  return 'Could not reach the server. Your changes are still here; check your connection and try again.'
}

/** Keeps the saved profile and the account menu (company name, email) in step. */
function useKeepSaved() {
  const queryClient = useQueryClient()
  return (profile: Profile) => {
    queryClient.setQueryData(profileKeys.me, profile)
    const session = useSessionStore.getState()
    if (session.provider && session.accessToken)
      session.signIn(session.accessToken, {
        ...session.provider,
        companyName: profile.companyName,
        email: profile.email,
      })
  }
}

export type LogoChange = { kind: 'keep' } | { kind: 'remove' } | { kind: 'upload'; file: File }

/** Saves the fields, then the logo if it changed: one Save for the whole page. */
export function useSaveProfile() {
  const keepSaved = useKeepSaved()
  const mutation = useMutation({
    mutationFn: async ({ update, logo }: { update: ProfileUpdate; logo: LogoChange }) => {
      let saved = await profileService.update(update)
      if (logo.kind === 'upload')
        saved = await profileService.uploadLogo(await shrinkLogo(logo.file))
      if (logo.kind === 'remove') saved = await profileService.removeLogo()
      return saved
    },
    onSuccess: keepSaved,
  })
  return {
    save: async (update: ProfileUpdate, logo: LogoChange) => {
      try {
        return await mutation.mutateAsync({ update, logo })
      } catch (error) {
        // The HttpError rides along so the form can place field errors; the message is plain words.
        throw Object.assign(new Error(saveMessage(error)), { cause: error })
      }
    },
    saving: mutation.isPending,
  }
}

/** D-05: the account moves to the new country's shard; the person stays signed in. */
export function useChangeCountry() {
  const keepSaved = useKeepSaved()
  const mutation = useMutation({
    mutationFn: profileService.changeCountry,
    onSuccess: keepSaved,
  })
  return {
    change: async (countryCode: string) => {
      try {
        return await mutation.mutateAsync(countryCode)
      } catch {
        throw new Error('Your account wasn’t moved. Nothing changed; try again.')
      }
    },
    changing: mutation.isPending,
  }
}

/** D-08. Throws a message for the form; `wrongCurrent` marks the current-password field. */
export function useChangePassword() {
  const mutation = useMutation({
    mutationFn: ({ current, next }: { current: string; next: string }) =>
      profileService.changePassword(current, next),
  })
  return {
    change: async (current: string, next: string) => {
      try {
        await mutation.mutateAsync({ current, next })
      } catch (error) {
        const fields = fieldErrors(error)
        if (fields.newPassword) throw new Error(fields.newPassword)
        if (
          fields.currentPassword ||
          (error instanceof HttpError && (error.status === 400 || error.status === 422))
        )
          throw Object.assign(new Error('That isn’t your current password.'), {
            wrongCurrent: true,
          })
        throw new Error(
          error instanceof HttpError && error.status < 500
            ? error.message
            : 'The password wasn’t changed. Try again in a moment.',
        )
      }
    },
    changing: mutation.isPending,
  }
}

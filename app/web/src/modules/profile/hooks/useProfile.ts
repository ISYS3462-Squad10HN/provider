import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fieldErrors, HttpError, signedInProviderId as signedInId } from '@/shared/http/httpClient'
import { isFinalAnswer, isTemporary } from '@/shared/http/temporary'
import { formatDate } from '@/shared/format'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { profileService, type Profile, type ProfileUpdate } from '../services/profileService'
import { LOGO_MIN_PX, shrinkLogo } from './shrinkLogo'

export const profileKeys = {
  // Kept per provider, so one account's profile is never shown to the next one signed in.
  me: (providerId: string | null) => ['profile', 'me', providerId] as const,
  countries: ['profile', 'countries'] as const,
}

function useProfileQuery() {
  const providerId = useSessionStore((s) => s.provider?.id ?? null)
  return {
    queryKey: profileKeys.me(providerId),
    queryFn: profileService.get,
    enabled: !!providerId,
  }
}

export function useProfile() {
  return useQuery(useProfileQuery())
}

/** The saved logo for the account circle in the top bar; null while loading or when there is none. */
export function useProfileLogo() {
  return useQuery({ ...useProfileQuery(), select: (p) => p.logoUrl }).data ?? null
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
    if (isTemporary(error))
      return 'The account service is busy or not responding. Your changes are still here; try again in a minute.'
    return error.message
  }
  return 'Could not reach the server. Your changes are still here; check your connection and try again.'
}

/**
 * Keeps the saved profile and the account menu (company name, email) in step. A save that ends
 * after its provider signed out (or another one signed in) changes nothing.
 */
function useKeepSaved() {
  const queryClient = useQueryClient()
  return (providerId: string | null, profile: Profile) => {
    if (!providerId || signedInId() !== providerId) return
    queryClient.setQueryData(profileKeys.me(providerId), profile)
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

/** The fields were saved, but the logo step after them failed. */
class LogoNotSaved extends Error {
  readonly saved: Profile
  constructor(saved: Profile, cause: unknown) {
    super('Logo not saved', { cause })
    this.saved = saved
  }
}

function logoMessage(error: unknown) {
  if (error instanceof HttpError && error.status === 413)
    return 'Your other changes are saved, but the logo is too large. It can be up to 5 MB.'
  if (fieldErrors(error).file)
    return `Your other changes are saved, but this logo can’t be used. Choose a JPG or PNG at least ${LOGO_MIN_PX} pixels on each side.`
  return 'Your other changes are saved, but the logo wasn’t. Try again.'
}

/** A save that failed part-way; `saved` is what the server now holds, when the fields got through. */
export type SaveError = Error & { saved?: Profile }

/** Saves the fields, then the logo if it changed: one Save for the whole page. */
export function useSaveProfile() {
  const keepSaved = useKeepSaved()
  const mutation = useMutation({
    // Every request acts for the provider who pressed Save: once they are signed out (or someone else signs
    // in), the steps not sent yet are dropped, and the results are not kept (useKeepSaved).
    mutationFn: async ({
      update,
      logo,
      providerId,
    }: {
      update: ProfileUpdate
      logo: LogoChange
      providerId: string | null
    }) => {
      const fields = await profileService.update(update, providerId)
      try {
        if (logo.kind === 'upload')
          return await profileService.uploadLogo(await shrinkLogo(logo.file), providerId)
        if (logo.kind === 'remove') {
          await profileService.removeLogo(providerId)
          return { ...fields, logoUrl: null }
        }
      } catch (error) {
        throw new LogoNotSaved(fields, error)
      }
      return fields
    },
    onSuccess: (profile, { providerId }) => keepSaved(providerId, profile),
  })
  return {
    /** `providerId`: the provider the form was opened for; nothing is sent once they are signed out. */
    save: async (update: ProfileUpdate, logo: LogoChange, providerId: string | null) => {
      try {
        return await mutation.mutateAsync({ update, logo, providerId })
      } catch (error) {
        if (error instanceof LogoNotSaved) {
          // The fields are on the server now: show them as saved, and keep the logo change to retry.
          keepSaved(providerId, error.saved)
          throw Object.assign(new Error(logoMessage(error.cause)), {
            cause: error.cause,
            saved: error.saved,
          })
        }
        // The HttpError rides along so the form can place field errors; the message is plain words.
        throw Object.assign(new Error(saveMessage(error)), { cause: error })
      }
    },
    saving: mutation.isPending,
  }
}

/** The country can't change yet: when it can, from the service's two-month rule. */
function nextMoveDate(error: unknown) {
  if (!(error instanceof HttpError) || error.status !== 409) return null
  const { code, nextAllowedAt } = (error.body ?? {}) as { code?: unknown; nextAllowedAt?: unknown }
  return code === 'COUNTRY_CHANGE_COOLDOWN' && typeof nextAllowedAt === 'string'
    ? formatDate(nextAllowedAt)
    : null
}

/** A move that failed; `refused` when trying again won't help, so it belongs under the Country field. */
export type MoveError = Error & { refused?: boolean }

function moveError(error: unknown, fieldsSaved: boolean): MoveError {
  const also = fieldsSaved ? 'Your other changes are saved. ' : ''
  const date = nextMoveDate(error)
  if (date)
    return Object.assign(
      new Error(
        `${also}You can change your country once every two months. The next change is possible on ${date}.`,
      ),
      { refused: true },
    )
  if (fieldErrors(error).countryCode)
    return Object.assign(new Error(`${also}This country can’t be used. Choose another one.`), {
      refused: true,
    })
  // No answer at all: the move may have gone through. The service does nothing if asked for the same country again.
  if (!(error instanceof HttpError))
    return new Error(
      `${also}We didn’t hear back, so we can’t tell if your account moved. Try again; it won’t move twice.`,
    )
  return new Error(
    fieldsSaved
      ? 'Your other changes are saved, but your account wasn’t moved. Try again.'
      : 'Your account wasn’t moved. Nothing changed; try again.',
  )
}

/** D-05: the account moves to the new country's shard; the person stays signed in. */
export function useChangeCountry() {
  const keepSaved = useKeepSaved()
  const mutation = useMutation({
    mutationFn: ({ countryCode, providerId }: { countryCode: string; providerId: string | null }) =>
      profileService.changeCountry(countryCode, providerId),
    onSuccess: (profile, { providerId }) => keepSaved(providerId, profile),
  })
  return {
    /**
     * `providerId`: the provider who pressed Save; the move is never sent once they are signed out.
     * `fieldsSaved`: the same Save already stored other fields, so a failure says so.
     */
    change: async (countryCode: string, providerId: string | null, fieldsSaved = false) => {
      try {
        return await mutation.mutateAsync({ countryCode, providerId })
      } catch (error) {
        throw moveError(error, fieldsSaved)
      }
    },
    changing: mutation.isPending,
  }
}

/** D-08. Throws a message for the form; `wrongCurrent` marks the current-password field. */
export function useChangePassword() {
  const mutation = useMutation({
    mutationFn: ({ current, next }: { current: string; next: string }) =>
      profileService.changePassword(current, next, signedInId()),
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
          isFinalAnswer(error)
            ? error.message
            : 'The password wasn’t changed. Try again in a moment.',
        )
      }
    },
    changing: mutation.isPending,
  }
}

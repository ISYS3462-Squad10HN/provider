import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HttpError } from '@/shared/http/httpClient'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { profileService, type Profile, type ProfileUpdate } from '../services/profileService'
import { profileKeys, useChangeCountry, useSaveProfile, type SaveError } from './useProfile'

vi.mock('./shrinkLogo', () => ({ shrinkLogo: (file: File) => Promise.resolve(file) }))

const before: Profile = {
  id: 'p-1',
  companyName: 'Sakura Stay',
  category: 'HOTEL',
  email: 'reception@sakurastay.jp',
  dialCode: '+81',
  phoneNumber: '9012345678',
  address: '1-2-3 Namba, Osaka',
  countryCode: 'JP',
  logoUrl: null,
  authMethod: 'LOCAL',
}
const update: ProfileUpdate = {
  companyName: 'Sakura Stay Namba',
  category: 'HOTEL',
  email: 'desk@sakurastay.jp',
  dialCode: '+81',
  phoneNumber: '9012345678',
  address: '1-2-3 Namba, Osaka',
}
const after: Profile = { ...before, companyName: update.companyName, email: update.email }

let client: QueryClient
function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

function signInAs(id: string, companyName: string) {
  useSessionStore.getState().signIn('token', { id, email: `${id}@example.jp`, companyName })
}

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  signInAs('p-1', 'Sakura Stay')
})
afterEach(() => {
  vi.restoreAllMocks()
  useSessionStore.getState().signOut()
})

describe('useSaveProfile', () => {
  it('keeps the saved fields when the logo upload after them fails', async () => {
    vi.spyOn(profileService, 'update').mockResolvedValue(after)
    vi.spyOn(profileService, 'uploadLogo').mockRejectedValue(new HttpError(500, null))
    client.setQueryData(profileKeys.me('p-1'), before)
    const { result } = renderHook(() => useSaveProfile(), { wrapper })

    let failure: SaveError | undefined
    await act(async () => {
      await result.current
        .save(update, { kind: 'upload', file: new File(['x'], 'logo.png') })
        .catch((e: SaveError) => (failure = e))
    })

    expect(failure?.saved).toEqual(after)
    expect(failure?.message).toBe('Your other changes are saved, but the logo wasn’t. Try again.')
    expect(client.getQueryData(profileKeys.me('p-1'))).toEqual(after)
    expect(useSessionStore.getState().provider?.companyName).toBe('Sakura Stay Namba')
  })

  it('changes nothing when another provider signed in before the save finished', async () => {
    let finish: (p: Profile) => void = () => {}
    vi.spyOn(profileService, 'update').mockReturnValue(new Promise((done) => (finish = done)))
    const { result } = renderHook(() => useSaveProfile(), { wrapper })

    let saving: Promise<Profile> | undefined
    act(() => {
      saving = result.current.save(update, { kind: 'keep' })
    })
    signInAs('p-2', 'Hanok House')
    await act(async () => {
      finish(after)
      await saving
    })

    expect(client.getQueryData(profileKeys.me('p-1'))).toBeUndefined()
    expect(client.getQueryData(profileKeys.me('p-2'))).toBeUndefined()
    expect(useSessionStore.getState().provider).toMatchObject({
      id: 'p-2',
      companyName: 'Hanok House',
    })
  })
})

describe('useChangeCountry', () => {
  it('changes nothing when the provider signed out before the move finished', async () => {
    let finish: (p: Profile) => void = () => {}
    vi.spyOn(profileService, 'changeCountry').mockReturnValue(
      new Promise((done) => (finish = done)),
    )
    const { result } = renderHook(() => useChangeCountry(), { wrapper })

    let moving: Promise<Profile> | undefined
    act(() => {
      moving = result.current.change('KR')
    })
    useSessionStore.getState().signOut()
    await act(async () => {
      finish({ ...before, countryCode: 'KR' })
      await moving
    })

    expect(client.getQueryData(profileKeys.me('p-1'))).toBeUndefined()
    expect(useSessionStore.getState().provider).toBeNull()
  })
})

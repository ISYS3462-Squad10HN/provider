import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bookingKeys } from '@/modules/bookings/hooks/useBookingList'
import { useSessionStore } from '@/shared/stores/sessionStore'
import {
  Failure,
  find,
  press,
  reconnect,
  renderScreen,
  signIn,
  stubServer,
  type,
} from '@/test/screen'
import { GettingStarted } from './GettingStarted'

const COUNTS = 'GET /bookings/counts'
const PROFILE = 'GET /providers/me'
const branches = (country: string) => `GET /catalogue/${country}/branches`
const roomsOf = (country: string, id: string) => `GET /catalogue/${country}/branches/${id}/rooms`
const TITLE = 'Get ready for your first booking'

const branch = (id: string, cityCode = 'JP-OSA') => ({
  branchId: id,
  name: `Branch ${id}`,
  address: '1-1 Namba',
  cityCode,
  currency: 'JPY',
})
const room = (branchId: string) => ({
  roomId: `r-${branchId}`,
  branchId,
  name: 'Twin',
  roomType: 'SINGLE_TWIN_BED',
  sharedOnPartnerSites: false,
  listedQuantity: 2,
  maxGuests: 2,
  nightlyPrice: 9000,
  currency: 'JPY',
  amenities: [],
  images: [],
})
const none = { PENDING: 0, CONFIRMED: 0, CANCELLED: 0, ARCHIVED: 0 }
/** The account service leaves out what is empty: a new provider's category and logo. */
const profile = (changes = {}) => ({ id: 'p-1', ...changes })

/** A provider who just signed up; `answers` says how much further this one is. */
function open(answers: Record<string, unknown> = {}) {
  const server = stubServer({
    [COUNTS]: none,
    [PROFILE]: profile(),
    [branches('JP')]: [],
    [branches('KR')]: [],
    'GET /catalogue/JP/markets': [{ cityCode: 'JP-OSA', name: 'Osaka' }],
    'GET /catalogue/KR/markets': [{ cityCode: 'KR-SEO', name: 'Seoul' }],
    ...answers,
  })
  const { router, client } = renderScreen(
    [
      { path: '/bookings', element: <GettingStarted /> },
      // Its code is still on the way.
      { path: '/branches/slow', lazy: () => new Promise<never>(() => {}) },
      { path: '*', element: <p>another page</p> },
    ],
    '/bookings',
  )
  return { server, router, client }
}
/** Waits until nothing is being asked for any more, before checking that something is not there. */
async function settled({ server, client }: ReturnType<typeof open>, call: string) {
  await waitFor(() => expect(server.calls(call).length).toBeGreaterThan(0))
  await waitFor(() => expect(client.isFetching()).toBe(0))
  await act(() => new Promise((done) => setTimeout(done, 20)))
}
async function fillBranch() {
  press('Add branch')
  type(/Branch name/, 'Osaka Namba')
  await find(/City/, 'Osaka')
  type(/^Address/, '1-1 Namba')
}
const address = (link: string) => screen.getByRole('link', { name: link }).getAttribute('href')

beforeEach(() => signIn())
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  useSessionStore.getState().signOut()
})

describe('GettingStarted', () => {
  it('starts with the category, and offers only that step', async () => {
    open()
    expect(await screen.findByRole('heading', { name: TITLE })).toBeTruthy()
    expect(screen.getByText('0 of 3 done')).toBeTruthy()
    expect(address('Choose category')).toBe('/profile#category')
    // The service refuses a branch until there is a category.
    expect(screen.queryByRole('button', { name: 'Add branch' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Add rooms' })).toBeNull()
  })

  it('adds the first branch right here, then opens it', async () => {
    const { server, router } = open({
      [PROFILE]: profile({ category: 'MOTEL_HOSTEL' }),
      'POST /catalogue/JP/branches': branch('br-1'),
    })
    expect(await screen.findByText('1 of 3 done')).toBeTruthy()
    expect(screen.getByText('Motel/Hostel')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Choose category' })).toBeNull()

    await fillBranch()
    fireEvent.submit(document.querySelector('dialog form')!)
    await waitFor(() => expect(router.state.location.pathname).toBe('/branches/br-1'))
    expect(server.calls('POST /catalogue/JP/branches').map((c) => c.body)).toEqual([
      { name: 'Osaka Namba', address: '1-1 Namba', cityCode: 'JP-OSA' },
    ])
  })

  it('closes the form once the branch is saved, so it can’t be added twice', async () => {
    const { server } = open({
      [PROFILE]: profile({ category: 'HOTEL' }),
      'POST /catalogue/JP/branches': branch('slow'),
    })
    await screen.findByText('1 of 3 done')
    await fillBranch()
    fireEvent.submit(document.querySelector('dialog form')!)
    await waitFor(() => expect(server.calls('POST /catalogue/JP/branches')).toHaveLength(1))
    await waitFor(() => expect(document.querySelector('dialog form')).toBeNull())
    expect(screen.getByText(TITLE)).toBeTruthy()
  })

  it('keeps a branch being typed when a colleague finishes the steps meanwhile', async () => {
    const { server } = open({
      [PROFILE]: profile({ category: 'HOTEL' }),
      [roomsOf('JP', 'br-1')]: [room('br-1')],
    })
    await screen.findByText('1 of 3 done')
    press('Add branch')
    type(/Branch name/, 'Osaka Namba')
    server.answer(branches('JP'), [branch('br-1')])
    await reconnect()
    await waitFor(() => expect(screen.queryByText(TITLE)).toBeNull())
    expect(screen.getByLabelText<HTMLInputElement>(/Branch name/).value).toBe('Osaka Namba')
  })

  it('sends the provider to the new room of their first branch', async () => {
    open({
      [PROFILE]: profile({ category: 'HOTEL' }),
      [branches('KR')]: [branch('br 1', 'KR-SEO')],
      [roomsOf('KR', 'br%201')]: [],
    })
    expect(await screen.findByText('2 of 3 done')).toBeTruthy()
    expect(address('Add rooms')).toBe('/branches/br%201/rooms/new')
    expect(screen.queryByRole('button', { name: 'Add branch' })).toBeNull()
  })

  it('is gone once there is a category and any branch has rooms', async () => {
    const page = open({
      [PROFILE]: profile({ category: 'HOTEL' }),
      [branches('JP')]: [branch('br-1'), branch('br-2')],
      [roomsOf('JP', 'br-1')]: [],
      [roomsOf('JP', 'br-2')]: [room('br-2')],
    })
    await settled(page, roomsOf('JP', 'br-2'))
    expect(screen.queryByText(TITLE)).toBeNull()
  })

  it('doesn’t come back for a moment after the last step is done', async () => {
    const page = open({
      [PROFILE]: profile({ category: 'HOTEL' }),
      [branches('JP')]: [branch('br-1')],
      [roomsOf('JP', 'br-1')]: [],
    })
    fireEvent.click(await screen.findByRole('link', { name: 'Add rooms' }))
    expect(await screen.findByText('another page')).toBeTruthy()
    // What saving the room does.
    await act(() => page.client.invalidateQueries({ queryKey: ['branches'] }))
    let answer = (_rooms: unknown[]) => {}
    page.server.answer(roomsOf('JP', 'br-1'), () => new Promise((done) => (answer = done)))
    await act(() => page.router.navigate('/bookings'))
    await waitFor(() => expect(page.server.calls(roomsOf('JP', 'br-1'))).toHaveLength(2))
    expect(screen.queryByText(TITLE)).toBeNull()
    answer([room('br-1')])
    await settled(page, PROFILE)
    expect(screen.queryByText(TITLE)).toBeNull()
  })

  it('never shows, and asks for no branches, once a booking has come', async () => {
    const page = open({ [COUNTS]: { ...none, CANCELLED: 1 } })
    await settled(page, PROFILE)
    expect(screen.queryByText(TITLE)).toBeNull()
    expect(page.server.sent.map((s) => s.call).sort()).toEqual([COUNTS, PROFILE])
  })

  it('still helps while the bookings can’t be read, until it turns out there are some', async () => {
    const { server, client } = open({ [COUNTS]: new Failure(503) })
    expect(await screen.findByText(TITLE)).toBeTruthy()
    let answer = (_counts: unknown) => {}
    server.answer(COUNTS, () => new Promise((done) => (answer = done)))
    act(() => void client.refetchQueries({ queryKey: bookingKeys.counts(null) }))
    await waitFor(() => expect(server.calls(COUNTS)).toHaveLength(2))
    await act(() => new Promise((done) => setTimeout(done, 20)))
    expect(screen.getByText(TITLE)).toBeTruthy()
    answer({ ...none, CONFIRMED: 2 })
    await waitFor(() => expect(screen.queryByText(TITLE)).toBeNull())
  })

  it.each([
    ['the profile', PROFILE],
    ['one country’s branches', branches('KR')],
    ['a branch’s rooms', roomsOf('JP', 'br-1')],
  ])('says nothing when %s can’t be read: a finished step is never asked for', async (_, call) => {
    const page = open({
      [PROFILE]: profile({ category: 'HOTEL' }),
      [branches('JP')]: [branch('br-1')],
      [roomsOf('JP', 'br-1')]: [],
      [call]: new Failure(503),
    })
    await settled(page, call)
    expect(screen.queryByText(TITLE)).toBeNull()
  })

  it('offers the logo only until there is one', async () => {
    open()
    expect(await screen.findByRole('link', { name: 'Add logo' })).toBeTruthy()
    cleanup()
    open({ [PROFILE]: profile({ logoUrl: '/logo.png' }) })
    expect(await screen.findByText(TITLE)).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Add logo' })).toBeNull()
  })
})

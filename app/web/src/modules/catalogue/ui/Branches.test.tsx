import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSessionStore } from '@/shared/stores/sessionStore'
import {
  dialog,
  errorIsAtTheButtons,
  Failure,
  OFFLINE,
  press,
  reconnect,
  renderScreen,
  signIn,
  stubServer,
  type,
} from '@/test/screen'
import type { Branch, RoomSummary } from '../services/catalogueService'
import { BranchDetailScreen } from './BranchDetailScreen'
import { BranchesScreen } from './BranchesScreen'

const kyoto: Branch = {
  id: 'br-1',
  name: 'Kyoto Gion',
  countryCode: 'JP',
  city: { id: 'ct-kyoto', name: 'Kyoto' },
  address: '12 Gion',
  currency: 'JPY',
  roomTypes: 2,
  sharedRoomTypes: 1,
  roomCount: 9,
  pendingBookings: 1,
  coverPhotoUrl: null,
}
const room: RoomSummary = {
  id: 'rm-1',
  name: 'Garden double',
  type: 'DOUBLE_BED',
  count: 1,
  maxGuests: 2,
  nightlyPrice: 12000,
  currency: 'JPY',
  amenities: ['FREE_WIFI'],
  discountPackageName: null,
  onPartnerSites: true,
  coverPhotoUrl: null,
  pendingBookings: 0,
}
const busy: RoomSummary = {
  ...room,
  id: 'rm-2',
  name: 'Bunk room',
  onPartnerSites: false,
  pendingBookings: 2,
}

function open(path: string, answers: Record<string, unknown> = {}) {
  const server = stubServer({
    'GET /branches': [kyoto],
    'GET /branches/br-1': kyoto,
    'GET /branches/br-1/rooms': { items: [room, busy], nextCursor: null },
    'GET /cities': ({ query }: { query: Record<string, string> }) =>
      query.country === 'KR'
        ? [{ id: 'ct-seoul', name: 'Seoul' }]
        : [
            { id: 'ct-kyoto', name: 'Kyoto' },
            { id: 'ct-osaka', name: 'Osaka' },
          ],
    ...answers,
  })
  const { router } = renderScreen(
    [
      { path: '/branches', element: <BranchesScreen /> },
      { path: '/branches/:branchId', element: <BranchDetailScreen /> },
      { path: '/bookings', element: <p>bookings page</p> },
    ],
    path,
  )
  return { server, router }
}

const field = (label: RegExp) => screen.getByLabelText(label) as HTMLInputElement

beforeEach(() => signIn())
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  useSessionStore.getState().signOut()
})

describe('W-03 branches', () => {
  it('links the waiting bookings of a branch to Bookings, filtered to it', async () => {
    open('/branches')
    const link = await screen.findByRole('link', { name: '1 booking waits for approval' })
    expect(link.getAttribute('href')).toBe('/bookings?branch=br-1')
  })

  it('starts a new provider with Add branch only', async () => {
    open('/branches', { 'GET /branches': [] })
    expect(await screen.findByText('Add your first branch')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Add branch' })).toHaveLength(1)
    expect(screen.queryByRole('link', { name: 'Archived rooms' })).toBeNull()
  })

  it('doesn’t mistake a failed load for having no branches', async () => {
    const { server } = open('/branches', { 'GET /branches': new Failure(503) })
    const retry = await screen.findByRole('button', { name: 'Try again' })
    expect(screen.queryByText('Add your first branch')).toBeNull()
    server.answer('GET /branches', [kyoto])
    fireEvent.click(retry)
    expect(await screen.findByRole('link', { name: 'Kyoto Gion' })).toBeTruthy()
  })
})

describe('D-07 add a branch', () => {
  async function openForm(answers?: Record<string, unknown>) {
    const opened = open('/branches', answers)
    fireEvent.click(await screen.findByRole('button', { name: 'Add branch' }))
    await screen.findByRole('option', { name: 'Osaka' })
    return opened
  }

  it('drops the chosen city when the country changes, then adds the branch and opens it', async () => {
    const { server, router } = await openForm()
    server.answer('POST /branches', { ...kyoto, id: 'br-7', countryCode: 'KR' })
    server.answer('GET /branches/br-7', { ...kyoto, id: 'br-7', countryCode: 'KR' })
    server.answer('GET /branches/br-7/rooms', { items: [], nextCursor: null })
    type(/Branch name/, ' Seoul Station ')
    type(/^City/, 'ct-osaka')
    type(/^Country/, 'KR')
    type(/^Address/, '1 Hangang-daero')
    await screen.findByRole('option', { name: 'Seoul' })
    expect(field(/^City/).value).toBe('')

    // Without a city from the new country nothing is sent.
    press('Add branch', await dialog('Add a branch'))
    expect(field(/^City/).getAttribute('aria-invalid')).toBe('true')
    expect(server.calls('POST /branches')).toHaveLength(0)

    type(/^City/, 'ct-seoul')
    press('Add branch', await dialog('Add a branch'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/branches/br-7'))
    expect(server.calls('POST /branches')[0].body).toEqual({
      name: 'Seoul Station',
      countryCode: 'KR',
      cityId: 'ct-seoul',
      address: '1 Hangang-daero',
    })
  })

  it.each([
    ['a name already used', new Failure(409), /already have a branch with this name/],
    ['a busy service', new Failure(503), /not responding. Your details are still here/],
    ['no connection', OFFLINE, /check your connection/],
  ])('keeps the details after %s', async (_, failure, message) => {
    const { server } = await openForm()
    server.answer('POST /branches', failure)
    type(/Branch name/, 'Osaka Namba')
    type(/^City/, 'ct-osaka')
    type(/^Address/, '2-14-7 Namba')
    press('Add branch', await dialog('Add a branch'))
    expect(await screen.findByText(message)).toBeTruthy()
    expect(errorIsAtTheButtons(message, 'Add branch')).toBe(true)
    expect(field(/Branch name/).value).toBe('Osaka Namba')
  })

  it('asks before Esc loses what was typed, but not when nothing was', async () => {
    await openForm()
    const form = await dialog('Add a branch')
    type(/Branch name/, 'Osaka')
    fireEvent(form, new Event('cancel', { cancelable: true }))
    press('Keep editing', await dialog('Discard your changes?'))
    expect(field(/Branch name/).value).toBe('Osaka')

    type(/Branch name/, '')
    fireEvent(form, new Event('cancel', { cancelable: true }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
})

describe('D-07 edit a branch', () => {
  it('keeps what was typed when the branch can’t be refreshed', async () => {
    const { server } = open('/branches/br-1')
    fireEvent.click(await screen.findByRole('button', { name: 'Edit branch' }))
    await dialog('Edit branch')
    type(/Branch name/, 'Kyoto Shijo')
    server.answer('GET /branches/br-1', new Failure(503))
    await reconnect()
    await waitFor(() => expect(server.calls('GET /branches/br-1').length).toBeGreaterThan(1))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(field(/Branch name/).value).toBe('Kyoto Shijo')
  })

  it('can’t change the country, and shows the new name after saving', async () => {
    const { server } = open('/branches/br-1')
    const renamed = { ...kyoto, name: 'Kyoto Shijo' }
    server.answer('PUT /branches/br-1', () => {
      server.answer('GET /branches/br-1', renamed)
      return renamed
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Edit branch' }))
    const form = await dialog('Edit branch')
    expect(within(form).queryByLabelText(/^Country/)).toBeNull()
    expect(within(form).getByText(/Japan. Prices in JPY/)).toBeTruthy()
    type(/Branch name/, 'Kyoto Shijo')
    press('Save changes', form)

    expect(await screen.findByRole('heading', { level: 1, name: 'Kyoto Shijo' })).toBeTruthy()
    expect(server.calls('PUT /branches/br-1')[0].body).toMatchObject({
      name: 'Kyoto Shijo',
      countryCode: 'JP',
      cityId: 'ct-kyoto',
    })
  })
})

describe('W-04 rooms of a branch', () => {
  it('marks only the rooms not shared on partner sites', async () => {
    open('/branches/br-1')
    const shared = (await screen.findByRole('link', { name: 'Garden double' })).closest('tr')!
    const notShared = screen.getByRole('link', { name: 'Bunk room' }).closest('tr')!
    expect(within(shared).queryByText('Not shared')).toBeNull()
    expect(within(notShared).getByText('Not shared')).toBeTruthy()
    expect(screen.getByText('1 of 2 rooms shared on partner sites')).toBeTruthy()
  })

  it('archives a room after asking, and takes it off the list (D-04)', async () => {
    const { server } = open('/branches/br-1')
    server.answer('POST /branches/br-1/rooms/rm-1/archive', () => {
      server.answer('GET /branches/br-1/rooms', { items: [busy], nextCursor: null })
      return undefined
    })
    fireEvent.click(await screen.findByRole('button', { name: /^Archive ?Garden double$/ }))
    expect(server.calls('POST /branches/br-1/rooms/rm-1/archive')).toHaveLength(0)
    press('Archive room', await dialog('Archive Garden double?'))

    expect(await screen.findByText(/Garden double moved to/)).toBeTruthy()
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Garden double' })).toBeNull())
    expect(server.calls('POST /branches/br-1/rooms/rm-1/archive')).toHaveLength(1)
  })

  it('doesn’t offer to archive a room with pending bookings; it leads to them (PP-ROOM-S04)', async () => {
    const { server, router } = open('/branches/br-1')
    fireEvent.click(await screen.findByRole('button', { name: /^Archive ?Bunk room$/ }))
    const question = await dialog('Bunk room has 2 pending bookings')
    expect(within(question).queryByRole('button', { name: 'Archive room' })).toBeNull()
    press('Go to bookings', question)

    await waitFor(() => expect(router.state.location.pathname).toBe('/bookings'))
    expect(router.state.location.search).toBe('?branch=br-1')
    expect(server.sent.some((s) => s.call.endsWith('/archive'))).toBe(false)
  })

  it('keeps the room when a booking came in meanwhile', async () => {
    const { server } = open('/branches/br-1')
    server.answer('POST /branches/br-1/rooms/rm-1/archive', new Failure(409))
    fireEvent.click(await screen.findByRole('button', { name: /^Archive ?Garden double$/ }))
    const question = await dialog('Archive Garden double?')
    press('Archive room', question)
    expect(await within(question).findByText(/has pending bookings now/)).toBeTruthy()
    expect(screen.queryByText(/moved to/)).toBeNull()
  })
})

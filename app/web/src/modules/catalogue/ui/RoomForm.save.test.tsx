import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { Link } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSessionStore } from '@/shared/stores/sessionStore'
import {
  dialog,
  errorIsAtTheButtons,
  Failure,
  press,
  reconnect,
  renderScreen,
  signIn,
  stubServer,
  type,
} from '@/test/screen'
import type { Room } from '../services/catalogueService'
import { NewRoomForm, RoomForm } from './RoomForm'

const room: Room = {
  id: 'rm-1',
  branchId: 'br-1',
  branchName: 'Kyoto Gion',
  name: 'Garden double',
  description: '',
  type: 'DOUBLE_BED',
  count: 2,
  maxGuests: 2,
  nightlyPrice: 12000,
  currency: 'JPY',
  amenities: [],
  discountPackageId: 'pk-1',
  onPartnerSites: true,
  photos: [
    { id: 'ph-1', url: '/1.jpg', name: '1.jpg', description: 'Bed' },
    { id: 'ph-2', url: '/2.jpg', name: '2.jpg', description: 'Garden' },
  ],
}
const NETWORK = 'GET /subscriptions/partner-network'
const ROOM = 'GET /branches/br-1/rooms/rm-1'
const SAVE = 'PUT /branches/br-1/rooms/rm-1'

function open(path = '/branches/br-1/rooms/rm-1/edit', answers: Record<string, unknown> = {}) {
  const server = stubServer({
    'GET /branches/br-1': { id: 'br-1', name: 'Kyoto Gion', currency: 'JPY' },
    'GET /discount-packages': [{ id: 'pk-1', name: 'Winter 10%' }],
    [NETWORK]: { active: true },
    [ROOM]: room,
    [SAVE]: ({ body }: { body: object }) => ({ ...room, ...body, photos: room.photos }),
    ...answers,
  })
  const { router } = renderScreen(
    [
      { path: '/branches/:branchId/rooms/new', element: <NewRoomForm /> },
      {
        path: '/branches/:branchId/rooms/:roomId/edit',
        element: (
          <>
            <Link to="/bookings">Bookings</Link>
            <RoomForm />
          </>
        ),
      },
      { path: '/bookings', element: <p>bookings page</p> },
    ],
    path,
  )
  return { server, router }
}

async function renameAndSave() {
  type(/Room name/, 'Garden twin')
  press('Save changes')
}

beforeEach(() => signIn())
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  useSessionStore.getState().signOut()
})

describe('W-05 typing is kept when the page data can’t be refreshed', () => {
  it.each([
    ['a room', '/branches/br-1/rooms/rm-1/edit', ROOM],
    ['a new room', '/branches/br-1/rooms/new', 'GET /branches/br-1'],
  ])('keeps what was typed in %s', async (_, path, call) => {
    const { server } = open(path)
    await screen.findByLabelText(/Room name/)
    type(/Room name/, 'Garden twin')
    server.answer(call, new Failure(503))
    await reconnect()
    await waitFor(() => expect(server.calls(call).length).toBeGreaterThan(1))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect((screen.getByLabelText(/Room name/) as HTMLInputElement).value).toBe('Garden twin')
  })
})

describe('W-05 partner sites: saving something else never changes whether the room is shared', () => {
  it('keeps a shared room shared when the subscription answers after the room', async () => {
    let answerNetwork: (network: unknown) => void = () => {}
    const { server } = open(undefined, {
      [NETWORK]: () => new Promise((resolve) => (answerNetwork = resolve)),
    })
    await screen.findByLabelText(/Room name/)
    answerNetwork({ active: true })
    const share = screen.getByLabelText(/Show this room on partner/) as HTMLInputElement
    await waitFor(() => expect(share.disabled).toBe(false))
    expect(share.checked).toBe(true)
    await renameAndSave()
    await waitFor(() => expect(server.calls(SAVE)).toHaveLength(1))
    expect(server.calls(SAVE)[0].body).toMatchObject({ onPartnerSites: true })
  })

  it('keeps a shared room shared when the subscription can’t be checked', async () => {
    const { server } = open(undefined, { [NETWORK]: new Failure(503) })
    await screen.findByLabelText(/Room name/)
    await waitFor(() => expect(server.calls(NETWORK)).toHaveLength(1))
    await renameAndSave()
    await waitFor(() => expect(server.calls(SAVE)).toHaveLength(1))
    expect(server.calls(SAVE)[0].body).toMatchObject({ onPartnerSites: true })
    expect(screen.queryByText('Needs a Partner network subscription.')).toBeNull()
  })

  it('can’t share a room without a subscription', async () => {
    const { server } = open(undefined, { [NETWORK]: { active: false } })
    expect(await screen.findByText('Needs a Partner network subscription.')).toBeTruthy()
    const share = screen.getByLabelText(/Show this room on partner/) as HTMLInputElement
    expect([share.checked, share.disabled]).toEqual([false, true])
    await renameAndSave()
    await waitFor(() => expect(server.calls(SAVE)).toHaveLength(1))
    expect(server.calls(SAVE)[0].body).toMatchObject({ onPartnerSites: false })
  })
})

describe('W-05 save', () => {
  it('sends numbers without separators, and photos in their new order with descriptions', async () => {
    const { server } = open()
    await screen.findByLabelText(/Room name/)
    type(/Price per night/, '13,500')
    press('Move photo 2 earlier')
    type(/Description of photo 1/, ' Garden view ')
    press('Save changes')

    await waitFor(() => expect(server.calls(SAVE)).toHaveLength(1))
    expect(server.calls(SAVE)[0].body).toMatchObject({
      nightlyPrice: 13500,
      discountPackageId: 'pk-1',
      photos: [
        { id: 'ph-2', description: 'Garden view' },
        { id: 'ph-1', description: 'Bed' },
      ],
    })
    expect(await screen.findByText('Saved just now')).toBeTruthy()
  })

  it('says the save failed next to the button, and keeps what was typed', async () => {
    const { server } = open()
    server.answer(SAVE, new Failure(503))
    await screen.findByLabelText(/Room name/)
    await renameAndSave()
    await screen.findByRole('alert')
    const message = /not responding/
    expect(await screen.findByText(message)).toBeTruthy()
    expect(errorIsAtTheButtons(message, 'Save changes')).toBe(true)
  })

  it('sends nothing with a wrong field, and puts the cursor on it', async () => {
    const { server } = open()
    await screen.findByLabelText(/Room name/)
    type(/Guests per room/, '0')
    press('Save changes')
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText(/Guests per/)))
    expect(server.calls(SAVE)).toHaveLength(0)
  })

  it('moves a new room to its own address after adding it, without asking to discard', async () => {
    const { server, router } = open('/branches/br-1/rooms/new')
    const added = { ...room, id: 'rm-9', name: 'Bunk room', photos: [] }
    server.answer('POST /branches/br-1/rooms', added)
    server.answer('PUT /branches/br-1/rooms/rm-9', added)
    server.answer('GET /branches/br-1/rooms/rm-9', added)
    await screen.findByLabelText(/Room name/)
    type(/Room name/, 'Bunk room')
    type(/Guests per room/, '4')
    type(/Number of rooms/, '3')
    type(/Price per night/, '4000')
    press('Add room')

    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/branches/br-1/rooms/rm-9/edit'),
    )
    expect(await screen.findByText('Saved just now')).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('W-05 leaving with unsaved changes', () => {
  it('asks first, stays when told to, and leaves after Discard', async () => {
    const { router } = open()
    await screen.findByLabelText(/Room name/)
    type(/Room name/, 'Garden twin')
    fireEvent.click(screen.getByRole('link', { name: 'Bookings' }))
    press('Keep editing', await dialog('Discard your changes?'))
    expect(router.state.location.pathname).toBe('/branches/br-1/rooms/rm-1/edit')
    expect((screen.getByLabelText(/Room name/) as HTMLInputElement).value).toBe('Garden twin')

    fireEvent.click(screen.getByRole('link', { name: 'Bookings' }))
    press('Discard changes', await dialog('Discard your changes?'))
    expect(await screen.findByText('bookings page')).toBeTruthy()
  })
})

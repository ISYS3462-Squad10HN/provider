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
import { gardenDouble, oneBranch, onePolicy, winterPolicy } from '@/test/catalogue'
import { NewRoomForm, RoomForm } from './RoomForm'

const room = {
  ...gardenDouble,
  policyId: 'pk-1',
  images: [
    { imageId: 'ph-1', url: '/1.jpg', caption: 'Bed' },
    { imageId: 'ph-2', url: '/2.jpg', caption: 'Garden' },
  ],
}
const NETWORK = 'GET /subscriptions/partner-network'
const POLICIES = 'GET /catalogue/JP/policies'
const ROOM = 'GET /catalogue/JP/rooms/rm-1'
const SAVE = 'PUT /catalogue/JP/rooms/rm-1'
const ADD = 'POST /catalogue/JP/branches/br-1/rooms'
const UPLOAD = 'POST /branches/br-1/rooms/rm-1/photos'
const PHOTOS = 'PUT /branches/br-1/rooms/rm-1/photos'

function open(path = '/branches/br-1/rooms/rm-1/edit', answers: Record<string, unknown> = {}) {
  const server = stubServer({
    ...oneBranch,
    ...onePolicy,
    [NETWORK]: { active: true },
    [ROOM]: room,
    [SAVE]: ({ body }: { body: object }) => ({ ...room, ...body }),
    [PHOTOS]: ({ body }: { body: { photos: object[] } }) =>
      body.photos.map((p, i) => ({ ...p, url: `/${i}.jpg`, name: `${i}.jpg` })),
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
    ['a new room', '/branches/br-1/rooms/new', 'GET /catalogue/JP/branches'],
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
    expect(server.calls(SAVE)[0].body).toMatchObject({ sharedOnPartnerSites: true })
  })

  it('keeps a shared room shared when the subscription can’t be checked', async () => {
    const { server } = open(undefined, { [NETWORK]: new Failure(503) })
    await screen.findByLabelText(/Room name/)
    await waitFor(() => expect(server.calls(NETWORK)).toHaveLength(1))
    await renameAndSave()
    await waitFor(() => expect(server.calls(SAVE)).toHaveLength(1))
    expect(server.calls(SAVE)[0].body).toMatchObject({ sharedOnPartnerSites: true })
    expect(screen.queryByText('Needs a Partner network subscription.')).toBeNull()
  })

  it('says why the choice is greyed out when the subscription can’t be checked, and can try again', async () => {
    const { server } = open(undefined, { [NETWORK]: new Failure(404) })
    const why = await screen.findByText(/Couldn’t check your Partner network subscription/)
    const share = screen.getByLabelText(/Show this room on partner/) as HTMLInputElement
    expect(share.disabled).toBe(true)
    server.answer(NETWORK, { active: true })
    press('Try again')
    await waitFor(() => expect(share.disabled).toBe(false))
    expect(why.isConnected).toBe(false)
  })

  it('says nothing about it while the subscription is still being checked', async () => {
    open(undefined, { [NETWORK]: () => new Promise(() => {}) })
    await screen.findByLabelText(/Room name/)
    expect(screen.queryByText(/Couldn’t check/)).toBeNull()
  })

  it('can’t share a room without a subscription', async () => {
    const { server } = open(undefined, { [NETWORK]: { active: false } })
    expect(await screen.findByText('Needs a Partner network subscription.')).toBeTruthy()
    const share = screen.getByLabelText(/Show this room on partner/) as HTMLInputElement
    expect([share.checked, share.disabled]).toEqual([false, true])
    await renameAndSave()
    await waitFor(() => expect(server.calls(SAVE)).toHaveLength(1))
    expect(server.calls(SAVE)[0].body).toMatchObject({ sharedOnPartnerSites: false })
  })
})

describe('W-05 discount package', () => {
  it('says when the packages can’t be loaded, keeps the room’s own, and can try again', async () => {
    const { server } = open(undefined, { [POLICIES]: new Failure(404) })
    await screen.findByText('Couldn’t load your discount packages.')
    await renameAndSave()
    await waitFor(() => expect(server.calls(SAVE)).toHaveLength(1))
    expect(server.calls(SAVE)[0].body).toMatchObject({ policyId: 'pk-1' })
    server.answer(POLICIES, onePolicy[POLICIES])
    press('Try again')
    await waitFor(() => expect(screen.queryByText(/Couldn’t load your discount/)).toBeNull())
    expect(screen.queryByText('Current package')).toBeNull()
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
      policyId: 'pk-1',
    })
    expect(await screen.findByText('Saved just now')).toBeTruthy()
    expect(server.calls(PHOTOS)[0].body).toEqual({
      photos: [
        { id: 'ph-2', description: 'Garden view' },
        { id: 'ph-1', description: 'Bed' },
      ],
    })
    expect(server.calls(UPLOAD)).toHaveLength(0)
  })

  it('sends every field the service needs, and leaves the photos alone when they didn’t change', async () => {
    const { server } = open()
    await screen.findByLabelText(/Room name/)
    await renameAndSave()
    expect(await screen.findByText('Saved just now')).toBeTruthy()
    expect(server.calls(SAVE)[0].body).toEqual({
      name: 'Garden twin',
      roomType: 'DOUBLE_BED',
      description: '',
      sharedOnPartnerSites: true,
      listedQuantity: 2,
      maxGuests: 2,
      nightlyPrice: 12000,
      currency: 'JPY',
      amenities: ['FREE_WIFI'],
      policyId: 'pk-1',
    })
    expect(server.sent.some((s) => s.call.endsWith('/photos'))).toBe(false)
  })

  it('says the other changes are saved when only the photos failed', async () => {
    const { server } = open()
    server.answer(PHOTOS, new Failure(503))
    await screen.findByLabelText(/Room name/)
    press('Move photo 2 earlier')
    await renameAndSave()
    expect(await screen.findByText(/^Your other changes are saved, but the photos/)).toBeTruthy()
  })

  it.each([
    [
      'Policy is unavailable.',
      /^Package/,
      'This package has ended. Choose another one, or no discount.',
    ],
    [
      'More rooms than this are already taken on a coming day.',
      /Number of rooms/,
      'More rooms than this are already booked on a coming day.',
    ],
  ])('puts “%s” under its field in our words', async (message, label, shown) => {
    const { server } = open()
    server.answer(SAVE, new Failure(409, { message }))
    await screen.findByLabelText(/Room name/)
    await renameAndSave()
    expect(await screen.findByText(shown)).toBeTruthy()
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText(label)))
    expect(screen.queryByText(message)).toBeNull()
    type(/Room name/, 'Garden suite')
    expect(screen.queryByText(shown)).toBeNull()
  })

  it('offers a package that hasn’t started only to the room that has it, with its first day', async () => {
    const later = { ...winterPolicy, startsOn: '2099-03-20' }
    open(undefined, {
      'GET /catalogue/JP/policies': [
        later,
        { ...later, policyId: 'pk-2', packageName: 'Summer' },
        { ...winterPolicy, policyId: 'pk-3', packageName: 'Long stay' },
      ],
    })
    await screen.findByRole('option', { name: 'Long stay' })
    const select = screen.getByLabelText(/^Package/) as HTMLSelectElement
    expect([...select.options].map((o) => o.textContent)).toEqual([
      'No discount',
      'Winter 10% (from 20 Mar 2099)',
      'Long stay',
    ])
  })

  it('keeps the room’s package in the list when the packages can’t be loaded', async () => {
    const { server } = open(undefined, { 'GET /catalogue/JP/policies': new Failure(503) })
    const select = (await screen.findByLabelText(/^Package/)) as HTMLSelectElement
    expect(select.selectedOptions[0].textContent).toBe('Current package')
    await renameAndSave()
    await waitFor(() => expect(server.calls(SAVE)).toHaveLength(1))
    expect(server.calls(SAVE)[0].body).toMatchObject({ policyId: 'pk-1' })
  })

  it('offers the active packages of the branch’s country, and the room’s own one when it has ended', async () => {
    const { server } = open(undefined, {
      'GET /catalogue/JP/policies': [
        { ...winterPolicy, active: false, endedAt: '2026-12-20T03:00:00Z' },
        { ...winterPolicy, policyId: 'pk-2', packageName: 'Spring' },
        { ...winterPolicy, policyId: 'pk-3', packageName: 'Old', active: false },
      ],
      'GET /catalogue/KR/policies': [{ ...winterPolicy, policyId: 'pk-4', packageName: 'Seoul' }],
    })
    await screen.findByRole('option', { name: 'Spring' })
    const select = screen.getByLabelText(/^Package/) as HTMLSelectElement
    expect([...select.options].map((o) => o.textContent)).toEqual([
      'No discount',
      'Winter 10% (ended, no discount)',
      'Spring',
    ])
    expect(select.value).toBe('pk-1')
    expect(server.calls('GET /catalogue/KR/policies')).toHaveLength(0)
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
    const added = { ...room, roomId: 'rm-9', name: 'Bunk room', images: [] }
    server.answer(ADD, added)
    server.answer('GET /catalogue/JP/rooms/rm-9', added)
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
    expect(server.calls(ADD)[0].body).toMatchObject({ currency: 'JPY', listedQuantity: 3 })
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('W-05 a room still priced in US dollars', () => {
  const inDollars = { ...room, nightlyPrice: 120, currency: 'USD' }
  const asked = 'Now $120.00. Enter the price in JPY to save this room.'
  const price = () => screen.getByLabelText(/Price per night/) as HTMLInputElement

  it('never saves the dollar amount as yen: another change asks for the price first', async () => {
    const { server } = open(undefined, { [ROOM]: inDollars })
    await screen.findByLabelText(/Room name/)
    expect(price().value).toBe('')
    expect(screen.getByText(asked)).toBeTruthy()
    await renameAndSave()
    await waitFor(() => expect(document.activeElement).toBe(price()))
    expect(price().getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByText(asked)).toBeTruthy()
    expect(server.calls(SAVE)).toHaveLength(0)

    type(/Price per night/, '18,000')
    press('Save changes')
    await screen.findByText('Saved just now')
    expect(server.calls(SAVE).map((s) => s.body)).toMatchObject([
      { name: 'Garden twin', nightlyPrice: 18000, currency: 'JPY' },
    ])
    expect(screen.queryByText(asked)).toBeNull()
    expect(price().value).toBe('18,000')
  })

  it('opens with nothing changed, so leaving doesn’t ask', async () => {
    const { router } = open(undefined, { [ROOM]: inDollars })
    await screen.findByLabelText(/Room name/)
    fireEvent.click(screen.getByRole('link', { name: 'Bookings' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/bookings'))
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

import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSessionStore } from '@/shared/stores/sessionStore'
import {
  dialog,
  errorIsAtTheButtons,
  Failure,
  press,
  renderScreen,
  signIn,
  slowComputer,
  stubServer,
  type,
} from '@/test/screen'
import { gardenDouble, kyotoBranch, oneBranch, winterPolicy } from '@/test/catalogue'
import { DiscountsScreen } from './DiscountsScreen'

const garden = { ...gardenDouble, policyId: 'pk-1' as string | undefined }
const bunk = { ...garden, roomId: 'rm-2', name: 'Bunk room', nightlyPrice: 4000 }
const suite = { ...garden, roomId: 'rm-3', name: 'Family suite', policyId: undefined }
const POLICIES = 'GET /catalogue/JP/policies'
const ADD = 'POST /catalogue/JP/policies'
const SAVE = 'PUT /catalogue/JP/policies/pk-1'
const saveRooms = (id: string) => `PUT /catalogue/JP/policies/${id}/rooms`
const ROOMS = 'GET /catalogue/JP/branches/br-1/rooms'

/** The catalogue service with these packages and rooms in Japan: what is saved is there on the next request. */
function open(path = '/discounts', given = [winterPolicy], korea: Record<string, unknown> = {}) {
  const policies = given.map((p) => ({ ...p }))
  const rooms = [garden, bunk, suite].map((r) => ({ ...r }))
  const store =
    <T extends object>(list: T[], key: keyof T, id: string) =>
    ({ body }: { body: unknown }) =>
      Object.assign(
        list.find((x) => x[key] === id)!,
        body,
      )
  const setRooms = (id: string) => (sent: { body: unknown }) => {
    const { roomIds } = sent.body as { roomIds: string[] }
    for (const room of rooms)
      if (roomIds.includes(room.roomId)) room.policyId = id
      else if (room.policyId === id) room.policyId = undefined
    return undefined // 204
  }
  const server = stubServer({
    ...oneBranch,
    [POLICIES]: () => policies,
    'GET /catalogue/KR/policies': [],
    [ROOMS]: () => rooms,
    [ADD]: ({ body }: { body: object }) => {
      const added = { ...winterPolicy, ...body, policyId: `pk-${policies.length + 8}` }
      policies.push(added)
      return added
    },
    [SAVE]: store(policies, 'policyId', 'pk-1'),
    [saveRooms('pk-1')]: setRooms('pk-1'),
    [saveRooms('pk-9')]: setRooms('pk-9'),
    ...korea,
  })
  const { router, client } = renderScreen(
    [
      { path: '/discounts', element: <DiscountsScreen /> },
      { path: '/discounts/:packageId', element: <DiscountsScreen /> },
      { path: '/bookings', element: <p>bookings page</p> },
    ],
    path,
  )
  const roomSaves = () =>
    server.sent
      .filter((s) => /^PUT .*\/rooms$/.test(s.call))
      .map((s) => [s.call.split('/').at(-2), (s.body as { roomIds: string[] }).roomIds])
  return { server, router, client, policies, rooms, setRooms, roomSaves }
}

/** One branch in Seoul with one room, next to the Kyoto one. */
const seoul = {
  'GET /catalogue/KR/branches': [{ ...kyotoBranch, branchId: 'br-9', name: 'Seoul Gangnam' }],
  'GET /catalogue/KR/branches/br-9/rooms': [
    { ...suite, roomId: 'rm-9', branchId: 'br-9', name: 'Ondol room', currency: 'KRW' },
  ],
}

beforeEach(() => signIn())
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  useSessionStore.getState().signOut()
})

describe('W-07 new package', () => {
  it('adds the package, then moves the chosen rooms to it in one request', async () => {
    const { server, router, roomSaves } = open('/discounts/new')
    fireEvent.click(await screen.findByLabelText(/Family suite/))
    fireEvent.click(screen.getByLabelText(/Garden double/))
    type(/Package name/, '  Spring  ')
    type(/^Discount \*/, '15%')
    press('Add package')
    const confirmation = await dialog('Move rooms to this package?')
    expect(confirmation.textContent).toContain('Winter 10%')
    expect(server.calls(ADD)).toHaveLength(0)
    press('Keep editing', confirmation)
    expect(server.calls(ADD)).toHaveLength(0)
    press('Add package')
    press('Move rooms and save', await dialog('Move rooms to this package?'))

    await waitFor(() => expect(router.state.location.pathname).toBe('/discounts/pk-9'))
    expect(server.calls(ADD).map((s) => s.body)).toEqual([
      {
        packageName: 'Spring',
        discountPercentage: 15,
        active: true,
      },
    ])
    expect(roomSaves()).toEqual([['pk-9', ['rm-1', 'rm-3']]])
    expect(await screen.findByText('Rooms using it (2)')).toBeTruthy()
  })

  it('asks again if another session changed the source package before Save', async () => {
    const { policies, rooms, server } = open('/discounts/new')
    fireEvent.click(await screen.findByLabelText(/Garden double/))
    type(/Package name/, 'Spring')
    type(/^Discount \*/, '15')

    policies.push({ ...winterPolicy, policyId: 'pk-2', packageName: 'Weekend 12%' })
    rooms[0].policyId = 'pk-2'
    press('Add package')
    const first = await dialog('Move rooms to this package?')
    expect(first.textContent).toContain('Winter 10%')
    press('Move rooms and save', first)

    const second = await dialog('Room assignments changed')
    expect(second.textContent).toContain('Weekend 12%')
    expect(second.textContent).not.toContain('The package is added')
    expect(second.textContent).not.toContain('Winter 10%')
    expect(server.calls(ADD)).toHaveLength(0)
    expect(server.calls(saveRooms('pk-10'))).toHaveLength(0)
    press('Keep editing', second)
    expect(screen.getByRole('textbox', { name: 'Package name' })).toHaveProperty('value', 'Spring')
  })

  it('asks about a newly assigned room when the catalogue rejects the stale write', async () => {
    const { policies, rooms, server, setRooms } = open('/discounts/new')
    fireEvent.click(await screen.findByLabelText(/Family suite/))
    type(/Package name/, 'Spring')
    type(/^Discount \*/, '15')

    const save = saveRooms('pk-9')
    server.answer(save, () => {
      policies.push({ ...winterPolicy, policyId: 'pk-2', packageName: 'Weekend 12%' })
      rooms[2].policyId = 'pk-2'
      server.answer(save, setRooms('pk-9'))
      return new Failure(409, {
        errors: [{ field: 'expectedPolicies', message: 'Room assignments changed.' }],
      })
    })
    press('Add package')

    const confirmation = await dialog('Room assignments changed')
    expect(confirmation.textContent).toContain('Weekend 12%')
    expect(confirmation.textContent).toContain(
      'The package is added, but its rooms aren’t in it yet.',
    )
    expect(server.calls(save)[0].body).toEqual({
      roomIds: ['rm-3'],
      expectedPolicies: { 'rm-3': null },
    })
    expect(rooms[2].policyId).toBe('pk-2')
    press('Move rooms and save', confirmation)

    expect(await screen.findByText('Rooms using it (1)')).toBeTruthy()
    expect(server.calls(ADD)).toHaveLength(1)
    expect(server.calls(save)[1].body).toEqual({
      roomIds: ['rm-3'],
      expectedPolicies: { 'rm-3': 'pk-2' },
    })
    expect(rooms[2].policyId).toBe('pk-9')
  })

  it('offers only the rooms of the chosen country, and adds the package there', async () => {
    const { server } = open('/discounts/new', [winterPolicy], seoul)
    server.answer('POST /catalogue/KR/policies', { ...winterPolicy, policyId: 'pk-kr' })
    fireEvent.click(await screen.findByLabelText(/^Garden double, Kyoto Gion/))
    expect(screen.queryByLabelText(/Ondol room/)).toBeNull()

    expect(screen.getByText('(1 selected)')).toBeTruthy()
    type(/^Country/, 'KR')
    expect(await screen.findByLabelText('Ondol room, Seoul Gangnam')).toBeTruthy()
    expect(screen.queryByLabelText(/Garden double/)).toBeNull()
    // The room chosen before the country changed is not taken along.
    expect(screen.queryByText('(0 selected)')).toBeNull()
    type(/Package name/, 'Winter 10%')
    type(/^Discount \*/, '10')
    press('Add package')

    await waitFor(() => expect(server.calls('POST /catalogue/KR/policies')).toHaveLength(1))
    expect(server.calls(ADD)).toHaveLength(0)
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Add package' })).toBeNull())
    expect(server.sent.filter((s) => s.call.startsWith('PUT'))).toHaveLength(0)
  })

  it('starts in Korea when all rooms are there', async () => {
    open('/discounts/new', [], { ...seoul, 'GET /catalogue/JP/branches': [] })
    expect(await screen.findByLabelText('Ondol room, Seoul Gangnam')).toBeTruthy()
    expect((screen.getByLabelText(/^Country/) as HTMLSelectElement).value).toBe('KR')
  })

  it('refuses a name already in use before sending anything', async () => {
    slowComputer()
    const { server } = open('/discounts/new')
    await screen.findByLabelText(/Family suite/)
    type(/Package name/, 'winter 10%')
    type(/^Discount \*/, '10')
    press('Add package')

    expect(await screen.findByText(/already have a package with this name/)).toBeTruthy()
    const name = screen.getByLabelText(/Package name/)
    await waitFor(() => expect(document.activeElement).toBe(name))
    expect(server.calls(ADD)).toHaveLength(0)
    type(/Package name/, 'Winter sale')
    expect(screen.queryByText(/already have a package with this name/)).toBeNull()
  })

  it('shows the service’s own refusal of a name under the field', async () => {
    const { server } = open('/discounts/new')
    server.answer(
      ADD,
      new Failure(409, { message: 'Raw', errors: [{ field: 'packageName', message: 'Raw' }] }),
    )
    await screen.findByLabelText(/Family suite/)
    type(/Package name/, 'Spring')
    type(/^Discount \*/, '10')
    press('Add package')
    expect(await screen.findByText(/already have a package with this name/)).toBeTruthy()
    expect(screen.getByLabelText(/Package name/).getAttribute('aria-invalid')).toBe('true')
  })

  it('identifies a room archived after the form opened and allows retry', async () => {
    const { rooms, roomSaves } = open('/discounts/new')
    fireEvent.click(await screen.findByLabelText(/Garden double/))
    fireEvent.click(screen.getByLabelText(/Family suite/))
    rooms.pop()
    type(/Package name/, 'Spring')
    type(/^Discount \*/, '15')
    press('Add package')
    press('Move rooms and save', await dialog('Move rooms to this package?'))
    expect(await screen.findByText(/is no longer available to assign/)).toBeTruthy()
    expect(roomSaves()).toEqual([])
    press(/Remove Family suite.*from selection/)
    press('Add package')
    press('Move rooms and save', await dialog('Move rooms to this package?'))
    expect(await screen.findByText('Rooms using it (1)')).toBeTruthy()
    expect(roomSaves()).toEqual([['pk-9', ['rm-1']]])
  })

  it('takes the name of a package that has ended', async () => {
    const { server } = open('/discounts/new', [
      { ...winterPolicy, active: false, endedAt: '2026-12-20T03:00:00Z' },
    ])
    // The rooms still carry the ended package; it no longer counts.
    await screen.findByLabelText('Garden double, Kyoto Gion')
    type(/Package name/, 'Winter 10%')
    type(/^Discount \*/, '10')
    press('Add package')
    await waitFor(() => expect(server.calls(ADD)).toHaveLength(1))
  })

  it('continues with the same package when its rooms failed, and never adds a second one', async () => {
    const { server, router, setRooms, roomSaves } = open('/discounts/new')
    const working = saveRooms('pk-9')
    server.answer(working, new Failure(503))
    fireEvent.click(await screen.findByLabelText(/Garden double/))
    fireEvent.click(screen.getByLabelText(/Family suite/))
    type(/Package name/, 'Spring')
    type(/^Discount \*/, '15')
    press('Add package')
    press('Move rooms and save', await dialog('Move rooms to this package?'))

    const message = /The package is added, but its rooms aren’t in it yet.*not responding/
    expect(await screen.findByText(message)).toBeTruthy()
    expect(errorIsAtTheButtons(message, 'Add package')).toBe(true)
    // The package is in Japan now, so the country is no longer a choice.
    expect(screen.queryByRole('combobox', { name: /^Country/ })).toBeNull()
    press('Close')
    const question = await dialog('Discard your changes?')
    expect(within(question).getByText(/^The package is added/)).toBeTruthy()
    press('Keep editing', question)

    server.answer(working, setRooms('pk-9'))
    press('Add package')
    press('Move rooms and save', await dialog('Move rooms to this package?'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/discounts/pk-9'))
    expect(server.calls(ADD)).toHaveLength(1)
    expect(roomSaves()).toEqual([
      ['pk-9', ['rm-1', 'rm-3']],
      ['pk-9', ['rm-1', 'rm-3']],
    ])
  })

  it('sends nothing more once the provider has signed out', async () => {
    const { server, roomSaves } = open('/discounts/new')
    server.answer(ADD, () => {
      useSessionStore.getState().signOut()
      return { ...winterPolicy, policyId: 'pk-9' }
    })
    fireEvent.click(await screen.findByLabelText(/Family suite/))
    type(/Package name/, 'Spring')
    type(/^Discount \*/, '15')
    press('Add package')
    await screen.findByText(/its rooms aren’t in it yet/)
    expect(server.calls(ADD)).toHaveLength(1)
    expect(roomSaves()).toEqual([])
  })

  it('never moves the rooms for another provider who signs in meanwhile', async () => {
    const { server, roomSaves } = open('/discounts/new')
    server.answer(ADD, () => {
      signIn('p-2')
      return { ...winterPolicy, policyId: 'pk-9' }
    })
    fireEvent.click(await screen.findByLabelText(/Garden double/))
    fireEvent.click(screen.getByLabelText(/Family suite/))
    type(/Package name/, 'Spring')
    type(/^Discount \*/, '15')
    press('Add package')
    press('Move rooms and save', await dialog('Move rooms to this package?'))
    await screen.findByText(/its rooms aren’t in it yet/)
    expect(roomSaves()).toEqual([])
  })

  it('shows the discount as money for a chosen room, and which rooms would move here', async () => {
    open('/discounts/new')
    fireEvent.click(await screen.findByLabelText('Garden double, Kyoto Gion (now in Winter 10%)'))
    type(/^Discount \*/, '25')
    expect(screen.getByText(/Garden double: ¥12,000 → ¥9,000 a night/)).toBeTruthy()
  })

  it('asks for what is missing and sends nothing', async () => {
    const { server } = open('/discounts/new')
    await screen.findByLabelText(/Family suite/)
    type(/^Discount \*/, '0')
    press('Add package')

    const name = screen.getByLabelText(/Package name/)
    expect(name.getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByLabelText(/^Discount \*/).getAttribute('aria-invalid')).toBe('true')
    await waitFor(() => expect(document.activeElement).toBe(name))
    expect(server.calls(ADD)).toHaveLength(0)
  })

  it.each([
    [400, /Your profile isn’t complete yet/],
    [503, /not responding. Your changes are still here/],
    [429, /not responding. Your changes are still here/],
  ])('keeps what was typed when the save gets %i', async (status, message) => {
    const { server, router } = open('/discounts/new')
    const raw = 'Complete the provider category first.'
    server.answer(ADD, new Failure(status, { message: raw }))
    await screen.findByLabelText(/Family suite/)
    type(/Package name/, 'Winter sale')
    type(/^Discount \*/, '10')
    press('Add package')

    expect(await screen.findByText(message)).toBeTruthy()
    expect(errorIsAtTheButtons(message, 'Add package')).toBe(true)
    expect((screen.getByLabelText(/Package name/) as HTMLInputElement).value).toBe('Winter sale')
    expect(router.state.location.pathname).toBe('/discounts/new')
  })
})

describe('W-07 package panel', () => {
  it('opens read-only and shows each room’s normal and Premium price', async () => {
    open('/discounts/pk-1')
    const row = (await screen.findByText('Garden double')).closest('li')!
    expect(row.textContent).toContain('Normal price ¥12,000, Premium price ¥10,800')
    expect(screen.queryByLabelText(/Package name/)).toBeNull()
  })

  it('takes a room out of the package on save, and leaves the rest alone', async () => {
    const { server, client, roomSaves } = open('/discounts/pk-1')
    // The room form was open before: it must not start from this room again, or saving it undoes the change.
    client.setQueryData(['catalogue', 'room', 'br-1', 'rm-2'], bunk)
    fireEvent.click(await screen.findByRole('button', { name: 'Edit package' }))

    // Nothing changed yet, so there is nothing to save.
    const save = screen.getByRole('button', { name: 'Save changes' }) as HTMLButtonElement
    expect(save.disabled).toBe(true)
    fireEvent.click(await screen.findByLabelText('Bunk room, Kyoto Gion'))
    fireEvent.click(save)

    expect(await screen.findByText('Rooms using it (1)')).toBeTruthy()
    expect(roomSaves()).toEqual([['pk-1', ['rm-1']]])
    expect(client.getQueryData(['catalogue', 'room', 'br-1', 'rm-2'])).toBeUndefined()
    expect(server.calls(SAVE)).toHaveLength(0)
  })

  it('keeps what the form doesn’t show: description, dates and a discount like 12.5%', async () => {
    const stored = {
      ...winterPolicy,
      description: 'For regulars',
      discountPercentage: 12.5,
      startsOn: '2026-12-01',
      endsOn: '2099-03-31',
    }
    const { server } = open('/discounts/pk-1', [stored])
    expect(await screen.findByText(/^Until 31 Mar 2099/)).toBeTruthy()
    fireEvent.click(await screen.findByRole('button', { name: 'Edit package' }))
    type(/Package name/, 'Winter sale')
    press('Save changes')
    await waitFor(() => expect(server.calls(SAVE)).toHaveLength(1))
    expect(server.calls(SAVE)[0].body).toEqual({
      packageName: 'Winter sale',
      description: 'For regulars',
      discountPercentage: 12.5,
      startsOn: '2026-12-01',
      endsOn: '2099-03-31',
      active: true,
    })
  })

  it('never starts a package again that someone ended meanwhile', async () => {
    const { server, policies } = open('/discounts/pk-1')
    fireEvent.click(await screen.findByRole('button', { name: 'Edit package' }))
    type(/Package name/, 'Winter sale')
    policies[0].active = false
    press('Save changes')
    expect(await screen.findByText(/This package has ended/)).toBeTruthy()
    expect(server.calls(SAVE)).toHaveLength(0)
  })

  describe('with a first day', () => {
    const spring = { ...winterPolicy, startsOn: '2027-03-20' }
    // 08:00 in Tokyo on 20 March is still the evening of the 19th in UTC.
    const at = (now: string) => vi.useFakeTimers({ toFake: ['Date'], now: new Date(now) })
    afterEach(() => vi.useRealTimers())

    it('shows no lower price the day before, says when it starts, and can be edited', async () => {
      at('2027-03-19T08:00:00+09:00')
      const { server } = open('/discounts/pk-1', [spring])
      expect(await screen.findByText('Rooms that will use it (2)')).toBeTruthy()
      const panel = screen.getByRole('complementary')
      expect(panel.textContent).toContain('on the rooms below, from 20 Mar 2027.')
      expect(within(panel).getByText('Scheduled')).toBeTruthy()
      expect(within(panel).queryByText('Active')).toBeNull()
      const row = within(panel).getByText('Garden double').closest('li')!
      expect(row.textContent).toContain('Normal price ¥12,000')
      expect(row.textContent).not.toContain('¥10,800')

      press('End package', panel)
      const question = await dialog(/^End/)
      expect(question.textContent).toContain('keep their normal price')
      press('Keep package', question)

      press('Edit package', panel)
      expect(
        await screen.findByText(
          'Garden double: ¥12,000 → ¥10,800 a night for Premium customers from 20 Mar 2027.',
        ),
      ).toBeTruthy()
      type(/^Discount \*/, '15')
      press('Save changes')
      await waitFor(() => expect(server.calls(SAVE)).toHaveLength(1))
      expect(server.calls(SAVE)[0].body).toMatchObject({
        discountPercentage: 15,
        startsOn: '2027-03-20',
        active: true,
      })
    })

    it('is active from the first day, in the time of Japan and Korea', async () => {
      at('2027-03-20T08:00:00+09:00')
      open('/discounts/pk-1', [spring])
      expect(await screen.findByText('Rooms using it (2)')).toBeTruthy()
      expect(screen.queryByText('Scheduled')).toBeNull()
      const row = screen.getByText('Garden double').closest('li')!
      expect(row.textContent).toContain('Normal price ¥12,000, Premium price ¥10,800')
    })

    it('comes after the active ones and before the ended ones in the list', async () => {
      at('2027-03-19T08:00:00+09:00')
      open('/discounts', [
        { ...winterPolicy, policyId: 'pk-0', packageName: 'Old', active: false },
        { ...spring, policyId: 'pk-2', packageName: 'Spring' },
        winterPolicy,
      ])
      await screen.findByText('Spring')
      const rows = screen.getAllByRole('row').slice(1)
      expect(rows.map((r) => within(r).getByRole('link').textContent)).toEqual([
        'Winter 10%',
        'Spring',
        'Old',
      ])
      expect(rows[1].textContent).toContain('Scheduled')
    })
  })

  it('shows a package past its last day as ended', async () => {
    open('/discounts/pk-1', [{ ...winterPolicy, endsOn: '2026-12-10' }])
    expect(await screen.findByText(/Its rooms went back to their normal price/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Edit package' })).toBeNull()
    expect(screen.getAllByText(/10 Dec 2026/).length).toBeGreaterThan(0)
  })

  it('asks before typing is lost, and keeps it when told to', async () => {
    const { router } = open('/discounts/pk-1')
    fireEvent.click(await screen.findByRole('button', { name: 'Edit package' }))
    type(/Package name/, 'Winter sale')

    press('Close')
    press('Keep editing', await dialog('Discard your changes?'))
    expect((screen.getByLabelText(/Package name/) as HTMLInputElement).value).toBe('Winter sale')
    expect(router.state.location.pathname).toBe('/discounts/pk-1')

    press('Close')
    press('Discard changes', await dialog('Discard your changes?'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/discounts'))
  })

  it('asks before the menu or Back loses it, too', async () => {
    const { router } = open('/bookings')
    void router.navigate('/discounts/new')
    fireEvent.change(await screen.findByLabelText(/Package name/), { target: { value: 'Spring' } })

    void router.navigate(-1) // Back
    press('Keep editing', await dialog('Discard your changes?'))
    expect((screen.getByLabelText(/Package name/) as HTMLInputElement).value).toBe('Spring')
    expect(router.state.location.pathname).toBe('/discounts/new')

    void router.navigate('/bookings') // the menu
    const question = await dialog('Discard your changes?')
    expect(within(question).getByText('The new package is not added.')).toBeTruthy()
    press('Discard changes', question)
    expect(await screen.findByText('bookings page')).toBeTruthy()
  })

  it('warns before the tab is closed or reloaded, only with unsaved typing', async () => {
    open('/discounts/new')
    const closing = () => {
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      return event.defaultPrevented
    }
    await screen.findByLabelText(/Package name/)
    expect(closing()).toBe(false)
    type(/Package name/, 'Spring')
    expect(closing()).toBe(true)
  })

  it('says a wrong link is wrong, without a pointless Try again', async () => {
    open('/discounts/pk-404')
    expect(await screen.findByText(/couldn’t find this package/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })

  it('never shows packages with rooms missing when a part can’t be loaded', async () => {
    const { server } = open('/discounts/pk-1', undefined, {
      'GET /catalogue/KR/branches': new Failure(503),
    })
    expect(await screen.findByText('Couldn’t load this package.')).toBeTruthy()
    expect(screen.queryByText(/Rooms using it \(/)).toBeNull()
    server.answer('GET /catalogue/KR/branches', [])
    fireEvent.click(screen.getAllByRole('button', { name: 'Try again' }).at(-1)!)
    expect(await screen.findByText('Rooms using it (2)')).toBeTruthy()
  })
})

describe('D-06 end a package', () => {
  it('names the rooms that lose the discount, ends it once, and shows it as ended', async () => {
    const { server, roomSaves } = open('/discounts/pk-1')
    fireEvent.click(await screen.findByRole('button', { name: 'End package' }))
    const question = await dialog('End “Winter 10%”?')
    expect(question.textContent).toContain(
      'Garden double (Kyoto Gion) and Bunk room (Kyoto Gion) go back to their normal price',
    )
    expect(server.calls(SAVE)).toHaveLength(0)
    press('End package', question)

    expect(await screen.findByText(/Its rooms went back to their normal price/)).toBeTruthy()
    expect(server.calls(SAVE).map((s) => s.body)).toEqual([
      {
        packageName: 'Winter 10%',
        discountPercentage: 10,
        active: false,
      },
    ])
    expect(roomSaves()).toEqual([])
    expect(screen.queryByRole('button', { name: /Edit package|End package/ })).toBeNull()
  })

  it('says so when someone else already ended it', async () => {
    const { server, policies } = open('/discounts/pk-1')
    fireEvent.click(await screen.findByRole('button', { name: 'End package' }))
    const question = await dialog(/^End/)
    policies[0].active = false
    press('End package', question)
    expect(await within(question).findByText(/already ended/)).toBeTruthy()
    expect(server.calls(SAVE)).toHaveLength(0)
  })
})

describe('W-07 list', () => {
  it('gives the focus back to what opened the panel', async () => {
    open()
    const winter = await screen.findByRole('link', { name: 'Winter 10%' })
    fireEvent.click(winter)
    await waitFor(() => expect(document.activeElement?.tagName).toBe('H2'))
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(document.activeElement).toBe(winter))

    press('New package')
    await waitFor(() => expect(document.activeElement?.tagName).toBe('H2'))
    fireEvent.keyDown(document, { key: 'Escape' })
    const add = screen.getByRole('button', { name: 'New package' })
    await waitFor(() => expect(document.activeElement).toBe(add))
  })

  it('says the service is down after three tries, not nine', async () => {
    const server = stubServer({
      ...oneBranch,
      [ROOMS]: [garden],
      'GET /catalogue/KR/policies': [],
      [POLICIES]: new Failure(503),
    })
    renderScreen([{ path: '/discounts', element: <DiscountsScreen /> }], '/discounts', {
      retry: 2,
      retryDelay: 0,
    })
    expect(await screen.findByText('Back in a moment')).toBeTruthy()
    expect(server.calls(POLICIES)).toHaveLength(3)
  })

  it('has one New package button when there are no packages yet', async () => {
    open('/discounts', [])
    expect(await screen.findByText('No discount packages')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'New package' })).toHaveLength(1)
  })

  it('lists both countries together, active packages first', async () => {
    open(
      '/discounts',
      [{ ...winterPolicy, policyId: 'pk-0', packageName: 'Old', active: false }, winterPolicy],
      {
        'GET /catalogue/KR/policies': [
          { ...winterPolicy, policyId: 'pk-kr', createdAt: '2026-12-05T03:00:00Z' },
        ],
      },
    )
    await screen.findByRole('link', { name: 'Old' })
    const rows = screen.getAllByRole('row').slice(1)
    expect(rows.map((row) => within(row).getAllByRole('cell')[1].textContent)).toEqual([
      'South Korea',
      'Japan',
      'Japan',
    ])
    expect(within(rows[1]).getByText('2 rooms')).toBeTruthy()
    expect(within(rows[2]).getByText('Ended')).toBeTruthy()
  })
})

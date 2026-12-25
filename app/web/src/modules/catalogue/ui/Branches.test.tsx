import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSessionStore } from '@/shared/stores/sessionStore'
import {
  dialog,
  errorIsAtTheButtons,
  Failure,
  find,
  OFFLINE,
  press,
  reconnect,
  renderScreen,
  signIn,
  slowComputer,
  stubServer,
  type,
} from '@/test/screen'
import {
  gardenDouble,
  kyotoBranch,
  market,
  oneBranch,
  onePolicy,
  winterPolicy,
} from '@/test/catalogue'
import { BranchDetailScreen } from './BranchDetailScreen'
import { BranchesScreen } from './BranchesScreen'

const room = { ...gardenDouble, listedQuantity: 1 }
const bunk = {
  ...gardenDouble,
  roomId: 'rm-2',
  name: 'Bunk room',
  listedQuantity: 8,
  sharedOnPartnerSites: false,
}
const JAPAN = 'GET /catalogue/JP/branches'
const KOREA = 'GET /catalogue/KR/branches'
const ROOMS = 'GET /catalogue/JP/branches/br-1/rooms'
const ARCHIVE = 'DELETE /catalogue/JP/rooms/rm-1'

function open(path: string, answers: Record<string, unknown> = {}) {
  const server = stubServer({
    ...oneBranch,
    [ROOMS]: [room, bunk],
    ...onePolicy,
    'GET /bookings/counts': { PENDING: 1, CONFIRMED: 0, CANCELLED: 0, ARCHIVED: 0 },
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

describe('W-04 while the service is down', () => {
  it('doesn’t repeat the retries inside each other', async () => {
    const server = stubServer({ ...oneBranch, ...onePolicy, [ROOMS]: new Failure(503) })
    renderScreen(
      [{ path: '/branches/:branchId', element: <BranchDetailScreen /> }],
      '/branches/br-1',
      {
        retry: 2,
        retryDelay: 0,
      },
    )
    expect(await screen.findByText('Back in a moment')).toBeTruthy()
    // Three for the header's numbers, whose first round the table shares, then the table's own two.
    expect(server.calls(ROOMS).length).toBeLessThanOrEqual(5)
  })
})

describe('W-03 branches', () => {
  it('links the waiting bookings of a branch to Bookings, filtered to it', async () => {
    open('/branches')
    const link = await screen.findByRole('link', { name: '1 booking waits for approval' })
    expect(link.getAttribute('href')).toBe('/bookings?branch=br-1')
  })

  it('starts a new provider with Add branch only', async () => {
    open('/branches', { [JAPAN]: [] })
    expect(await screen.findByText('Add your first branch')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Add branch' })).toHaveLength(1)
    expect(screen.queryByRole('link', { name: 'Archived rooms' })).toBeNull()
  })

  it('doesn’t mistake a failed load for having no branches', async () => {
    const { server } = open('/branches', { [JAPAN]: [], [KOREA]: new Failure(503) })
    const retry = await screen.findByRole('button', { name: 'Try again' })
    expect(screen.queryByText('Add your first branch')).toBeNull()
    server.answer(KOREA, [{ ...kyotoBranch, branchId: 'br-5', name: 'Seoul Gangnam' }])
    fireEvent.click(retry)
    expect(await screen.findByRole('link', { name: 'Seoul Gangnam' })).toBeTruthy()
  })

  it('shows the branches of both countries, each with its city, rooms and cover photo', async () => {
    const image = { imageId: 'ph-1', url: '/bunk.jpg', caption: null }
    const { server } = open('/branches', {
      [KOREA]: [{ ...kyotoBranch, branchId: 'br-5', name: 'Gangnam', cityCode: 'KR-SEL' }],
      [ROOMS]: [room, { ...bunk, images: [image] }],
      'GET /catalogue/KR/branches/br-5/rooms': [],
    })
    const kyoto = (await screen.findByRole('link', { name: 'Kyoto Gion' })).closest('li')!
    const gangnam = screen.getByRole('link', { name: 'Gangnam' }).closest('li')!
    expect(await within(kyoto).findByText('2 room types, 9 rooms')).toBeTruthy()
    expect(within(kyoto).getByText('12 Gion, Kyoto, Japan')).toBeTruthy()
    expect(kyoto.querySelector('img')!.getAttribute('src')).toBe('/bunk.jpg')
    expect(await within(gangnam).findByText('No rooms yet')).toBeTruthy()
    expect(within(gangnam).getByText('12 Gion, Seoul, South Korea')).toBeTruthy()
    expect(server.calls('GET /bookings/counts').map((c) => c.query.branchId)).toEqual(
      expect.arrayContaining(['br-1', 'br-5']),
    )
  })

  it('doesn’t say a branch has no rooms when they can’t be loaded', async () => {
    let answer: (value: unknown) => void = () => {}
    open('/branches', { [ROOMS]: () => new Promise((resolve) => (answer = resolve)) })
    expect(await screen.findByText('Loading rooms…')).toBeTruthy()
    answer(new Failure(503))
    expect(await screen.findByText('Couldn’t load its rooms')).toBeTruthy()
    expect(screen.queryByText('No rooms yet')).toBeNull()
    expect(screen.queryByText('No room photos yet')).toBeNull()
  })

  it('still shows the branches when the names of the cities can’t be loaded', async () => {
    open('/branches', { 'GET /catalogue/JP/markets': new Failure(503) })
    expect(await screen.findByText('12 Gion, JP-KYO, Japan')).toBeTruthy()
  })
})

describe('D-07 add a branch', () => {
  const ADD_IN_JAPAN = 'POST /catalogue/JP/branches'
  const ADD_IN_KOREA = 'POST /catalogue/KR/branches'

  async function openForm(answers?: Record<string, unknown>) {
    const opened = open('/branches', answers)
    fireEvent.click(await screen.findByRole('button', { name: 'Add branch' }))
    await waitFor(() => expect(field(/^City/).disabled).toBe(false))
    return opened
  }

  it('drops the chosen city when the country changes, then adds the branch and opens it', async () => {
    const { server, router } = await openForm()
    const added = { ...kyotoBranch, branchId: 'br-7', cityCode: 'KR-SEL', currency: 'KRW' }
    server.answer(ADD_IN_KOREA, added)
    server.answer(KOREA, [added])
    server.answer('GET /catalogue/KR/branches/br-7/rooms', [])
    type(/Branch name/, ' Seoul Station ')
    await find(/^City/, 'osa', 'Osaka')
    expect(field(/^City/).value).toBe('Osaka')
    type(/^Country/, 'KR')
    type(/^Address/, '1 Hangang-daero')
    await waitFor(() => expect(field(/^City/).disabled).toBe(false))
    expect(field(/^City/).value).toBe('')

    // Without a city from the new country nothing is sent.
    press('Add branch', await dialog('Add a branch'))
    expect(field(/^City/).getAttribute('aria-invalid')).toBe('true')
    expect(server.calls(ADD_IN_KOREA)).toHaveLength(0)

    await find(/^City/, 'Seoul')
    press('Add branch', await dialog('Add a branch'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/branches/br-7'))
    expect(server.calls(ADD_IN_KOREA)[0].body).toEqual({
      name: 'Seoul Station',
      cityCode: 'KR-SEL',
      address: '1 Hangang-daero',
    })
  })

  it.each([
    [
      'a profile without a category',
      new Failure(400, { message: 'Complete the provider category first.' }),
      /Open Profile, choose your category/,
    ],
    ['an account without access', new Failure(403), /isn’t allowed to change branches/],
    ['a busy service', new Failure(503), /not responding. Your details are still here/],
    ['no connection', OFFLINE, /check your connection/],
  ])('keeps the details after %s', async (_, failure, message) => {
    const { server } = await openForm()
    server.answer(ADD_IN_JAPAN, failure)
    type(/Branch name/, 'Osaka Namba')
    await find(/^City/, 'Osaka')
    type(/^Address/, '2-14-7 Namba')
    press('Add branch', await dialog('Add a branch'))
    expect(await screen.findByText(message)).toBeTruthy()
    expect(errorIsAtTheButtons(message, 'Add branch')).toBe(true)
    expect(field(/Branch name/).value).toBe('Osaka Namba')
  })

  it('puts what the service refused under its field, until something is changed', async () => {
    slowComputer()
    const { server } = await openForm()
    server.answer(
      ADD_IN_JAPAN,
      new Failure(400, {
        message: 'Validation failed.',
        errors: [{ field: 'address', message: 'size must be between 0 and 500' }],
      }),
    )
    type(/Branch name/, 'Osaka Namba')
    await find(/^City/, 'Osaka')
    type(/^Address/, '2-14-7 Namba')
    press('Add branch', await dialog('Add a branch'))
    const refused = 'This address can’t be used. Check it.'
    expect(await screen.findByText(refused)).toBeTruthy()
    await waitFor(() => expect(document.activeElement).toBe(field(/^Address/)))
    expect(screen.queryByText('Validation failed.')).toBeNull()
    type(/^Address/, '2-14-8 Namba')
    expect(screen.queryByText(refused)).toBeNull()
  })

  it('tells towns with the same name apart', async () => {
    await openForm({
      'GET /catalogue/JP/markets': [
        market('JP-ACO', 'Asahi'),
        market('JP-ACP', 'Asahi'),
        market('JP-OSA', 'Osaka'),
      ],
    })
    type(/^City/, 'asahi')
    expect(
      screen
        .getAllByRole('option')
        .filter((o) => o.tagName === 'LI')
        .map((o) => o.textContent),
    ).toEqual(['Asahi (ACO)', 'Asahi (ACP)'])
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
    server.answer(JAPAN, new Failure(503))
    await reconnect()
    await waitFor(() => expect(server.calls(JAPAN).length).toBeGreaterThan(1))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(field(/Branch name/).value).toBe('Kyoto Shijo')
  })

  it('can’t change the country, and shows the new name after saving', async () => {
    const { server } = open('/branches/br-1')
    const renamed = { ...kyotoBranch, name: 'Kyoto Shijo' }
    const EDIT = 'PUT /catalogue/JP/branches/br-1'
    server.answer(EDIT, () => {
      server.answer(JAPAN, [renamed])
      return renamed
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Edit branch' }))
    const form = await dialog('Edit branch')
    expect(within(form).queryByLabelText(/^Country/)).toBeNull()
    expect(within(form).getByText(/Japan. Prices in JPY/)).toBeTruthy()
    type(/Branch name/, 'Kyoto Shijo')
    press('Save changes', form)

    expect(await screen.findByRole('heading', { level: 1, name: 'Kyoto Shijo' })).toBeTruthy()
    expect(server.calls(EDIT)[0].body).toEqual({
      name: 'Kyoto Shijo',
      cityCode: 'JP-KYO',
      address: '12 Gion',
    })
  })
})

describe('W-04 which country a branch is in', () => {
  it('finds a Korean branch from its address alone', async () => {
    const { server } = open('/branches/br-5', {
      [KOREA]: [{ ...kyotoBranch, branchId: 'br-5', name: 'Gangnam', cityCode: 'KR-SEL' }],
      'GET /catalogue/KR/branches/br-5/rooms': [{ ...room, name: 'Executive king' }],
    })
    expect(await screen.findByRole('heading', { level: 1, name: 'Gangnam' })).toBeTruthy()
    expect(await screen.findByRole('link', { name: 'Executive king' })).toBeTruthy()
    // The header and the table share one request.
    expect(server.calls('GET /catalogue/KR/branches/br-5/rooms')).toHaveLength(1)
  })

  it('opens a branch while the other country can’t be reached', async () => {
    open('/branches/br-1', { [KOREA]: new Failure(503) })
    expect(await screen.findByRole('heading', { level: 1, name: 'Kyoto Gion' })).toBeTruthy()
  })
})

describe('W-04 rooms of a branch', () => {
  it('names a room’s discount package, and never says None when the names can’t be loaded', async () => {
    const answers = { [ROOMS]: [{ ...room, policyId: 'pk-1' }, bunk] }
    open('/branches/br-1', answers)
    expect(await screen.findByText('Winter 10%')).toBeTruthy()
    cleanup()

    open('/branches/br-1', { ...answers, 'GET /catalogue/JP/policies': new Failure(503) })
    const row = (await screen.findByRole('link', { name: 'Garden double' })).closest('tr')!
    expect(within(row).getByText('Has a package')).toBeTruthy()
    expect(within(row).queryByText('None')).toBeNull()
  })

  it('says None for a room without a package: the service leaves the field out', async () => {
    open('/branches/br-1')
    const row = (await screen.findByRole('link', { name: 'Garden double' })).closest('tr')!
    expect(within(row).getByText('None')).toBeTruthy()
    expect(within(row).queryByText('Has a package')).toBeNull()
  })

  it('shows no discount for a room whose package has ended', async () => {
    const ended = { ...winterPolicy, active: false, endedAt: '2026-12-20T03:00:00Z' }
    open('/branches/br-1', {
      [ROOMS]: [{ ...room, policyId: 'pk-1' }],
      'GET /catalogue/JP/policies': [ended],
    })
    const row = (await screen.findByRole('link', { name: 'Garden double' })).closest('tr')!
    expect(await within(row).findByText('None')).toBeTruthy()
    expect(within(row).queryByText('Winter 10%')).toBeNull()
  })

  it('says from when, for a package that hasn’t started', async () => {
    open('/branches/br-1', {
      [ROOMS]: [{ ...room, policyId: 'pk-1' }],
      'GET /catalogue/JP/policies': [{ ...winterPolicy, startsOn: '2099-03-20' }],
    })
    expect(await screen.findByText('Winter 10% (from 20 Mar 2099)')).toBeTruthy()
  })

  it('marks only the rooms not shared on partner sites', async () => {
    open('/branches/br-1')
    const shared = (await screen.findByRole('link', { name: 'Garden double' })).closest('tr')!
    const notShared = screen.getByRole('link', { name: 'Bunk room' }).closest('tr')!
    expect(within(shared).queryByText('Not shared')).toBeNull()
    expect(within(notShared).getByText('Not shared')).toBeTruthy()
    expect(await screen.findByText('1 of 2 rooms shared on partner sites')).toBeTruthy()
  })

  it('archives a room after asking, and takes it off the list (D-04)', async () => {
    const { server } = open('/branches/br-1')
    server.answer(ARCHIVE, () => {
      server.answer(ROOMS, [bunk])
      return undefined
    })
    fireEvent.click(await screen.findByRole('button', { name: /^Archive ?Garden double$/ }))
    expect(server.calls(ARCHIVE)).toHaveLength(0)
    press('Archive room', await dialog('Archive Garden double?'))

    expect(await screen.findByText(/Garden double moved to/)).toBeTruthy()
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Garden double' })).toBeNull())
    expect(server.calls(ARCHIVE)).toHaveLength(1)
  })

  it('keeps a room with pending bookings, and leads to them (PP-ROOM-S04)', async () => {
    const { server, router } = open('/branches/br-1')
    server.answer(ARCHIVE, new Failure(409, { message: 'This room has pending bookings.' }))
    fireEvent.click(await screen.findByRole('button', { name: /^Archive ?Garden double$/ }))
    press('Archive room', await dialog('Archive Garden double?'))
    const question = await dialog('Garden double has pending bookings')
    expect(within(question).queryByRole('button', { name: 'Archive room' })).toBeNull()
    expect(screen.queryByText(/moved to/)).toBeNull()
    press('Go to bookings', question)

    await waitFor(() => expect(router.state.location.pathname).toBe('/bookings'))
    expect(router.state.location.search).toBe('?branch=br-1')
  })

  it('counts a room that is already archived as archived, but not a failed request', async () => {
    const { server } = open('/branches/br-1')
    server.answer(ARCHIVE, new Failure(503))
    fireEvent.click(await screen.findByRole('button', { name: /^Archive ?Garden double$/ }))
    const question = await dialog('Archive Garden double?')
    press('Archive room', question)
    expect(await within(question).findByText('Could not archive the room. Try again.')).toBeTruthy()

    server.answer(ARCHIVE, new Failure(404, { message: 'Catalogue item not found.' }))
    press('Archive room', question)
    expect(await screen.findByText(/Garden double moved to/)).toBeTruthy()
  })
})

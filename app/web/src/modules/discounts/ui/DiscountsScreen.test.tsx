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
  stubServer,
  type,
} from '@/test/screen'
import type { DiscountPackage, RoomChoice } from '../services/discountService'
import { DiscountsScreen } from './DiscountsScreen'

const garden = {
  id: 'rm-1',
  name: 'Garden double',
  branchId: 'br-1',
  branchName: 'Kyoto',
  nightlyPrice: 12000,
  currency: 'JPY',
  coverPhotoUrl: null,
}
const bunk = { ...garden, id: 'rm-2', name: 'Bunk room', nightlyPrice: 4000 }
const winter: DiscountPackage = {
  id: 'pk-1',
  name: 'Winter 10%',
  percentage: 10,
  status: 'ACTIVE',
  createdAt: '2026-12-01T03:00:00Z',
  endedAt: null,
  rooms: [garden, bunk],
}
const choices: RoomChoice[] = [
  { ...garden, packageId: 'pk-1', packageName: 'Winter 10%' },
  { ...bunk, packageId: 'pk-1', packageName: 'Winter 10%' },
  { ...bunk, id: 'rm-3', name: 'Family suite', packageId: null, packageName: null },
]

function open(path = '/discounts', packages: DiscountPackage[] = [winter]) {
  const server = stubServer({
    'GET /discount-packages': { items: packages, nextCursor: null },
    'GET /discount-packages/pk-1': winter,
    'GET /discount-packages/rooms': choices,
  })
  const { router } = renderScreen(
    [
      { path: '/discounts', element: <DiscountsScreen /> },
      { path: '/discounts/:packageId', element: <DiscountsScreen /> },
      { path: '/bookings', element: <p>bookings page</p> },
    ],
    path,
  )
  return { server, router }
}

beforeEach(() => signIn())
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  useSessionStore.getState().signOut()
})

describe('W-07 new package', () => {
  it('sends the name, the discount as a number and the chosen rooms, then opens the package', async () => {
    const { server, router } = open('/discounts/new')
    server.answer('POST /discount-packages', { ...winter, id: 'pk-9', name: 'Spring' })
    server.answer('GET /discount-packages/pk-9', { ...winter, id: 'pk-9', name: 'Spring' })

    fireEvent.click(await screen.findByLabelText(/Family suite/))
    type(/Package name/, '  Spring  ')
    type(/^Discount \*/, '15%')
    press('Add package')

    await waitFor(() => expect(router.state.location.pathname).toBe('/discounts/pk-9'))
    expect(server.calls('POST /discount-packages')[0].body).toEqual({
      name: 'Spring',
      percentage: 15,
      roomIds: ['rm-3'],
    })
  })

  it('shows the discount as money for a chosen room, and which rooms would move here', async () => {
    open('/discounts/new')
    fireEvent.click(await screen.findByLabelText('Garden double, Kyoto (now in Winter 10%)'))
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
    expect(server.calls('POST /discount-packages')).toHaveLength(0)
  })

  it.each([
    [409, /already have a package with this name/],
    [503, /not responding. Your changes are still here/],
    [429, /not responding. Your changes are still here/],
  ])('keeps what was typed when the save gets %i', async (status, message) => {
    const { server, router } = open('/discounts/new')
    server.answer('POST /discount-packages', new Failure(status, { message: 'raw server text' }))
    await screen.findByLabelText(/Family suite/)
    type(/Package name/, 'Winter 10%')
    type(/^Discount \*/, '10')
    press('Add package')

    expect(await screen.findByText(message)).toBeTruthy()
    expect(errorIsAtTheButtons(message, 'Add package')).toBe(true)
    expect((screen.getByLabelText(/Package name/) as HTMLInputElement).value).toBe('Winter 10%')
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

  it('takes a room out of the package on save', async () => {
    const { server } = open('/discounts/pk-1')
    server.answer('PUT /discount-packages/pk-1', () => {
      server.answer('GET /discount-packages/pk-1', { ...winter, rooms: [garden] })
      return { ...winter, rooms: [garden] }
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Edit package' }))

    // Nothing changed yet, so there is nothing to save.
    const save = screen.getByRole('button', { name: 'Save changes' }) as HTMLButtonElement
    expect(save.disabled).toBe(true)
    fireEvent.click(await screen.findByLabelText('Bunk room, Kyoto'))
    fireEvent.click(save)

    expect(await screen.findByText('Rooms using it (1)')).toBeTruthy()
    expect(server.calls('PUT /discount-packages/pk-1')[0].body).toMatchObject({ roomIds: ['rm-1'] })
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
    const { server } = open('/discounts')
    server.answer('GET /discount-packages/pk-1', new Failure(404))
    fireEvent.click(await screen.findByRole('link', { name: 'Winter 10%' }))
    expect(await screen.findByText(/couldn’t find this package/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })

  it('offers Try again when the package can’t be loaded for a moment', async () => {
    const { server } = open('/discounts')
    server.answer('GET /discount-packages/pk-1', new Failure(503))
    fireEvent.click(await screen.findByRole('link', { name: 'Winter 10%' }))
    const retry = await screen.findByRole('button', { name: 'Try again' })
    server.answer('GET /discount-packages/pk-1', winter)
    fireEvent.click(retry)
    expect(await screen.findByText('Rooms using it (2)')).toBeTruthy()
  })
})

describe('D-06 end a package', () => {
  it('names the rooms that lose the discount, ends it once, and shows it as ended', async () => {
    const { server } = open('/discounts/pk-1')
    const ended = { ...winter, status: 'ENDED', endedAt: '2026-12-20T03:00:00Z', rooms: [] }
    server.answer('POST /discount-packages/pk-1/end', () => {
      server.answer('GET /discount-packages/pk-1', ended)
      return ended
    })
    fireEvent.click(await screen.findByRole('button', { name: 'End package' }))
    const question = await dialog('End “Winter 10%”?')
    expect(question.textContent).toContain(
      'Garden double (Kyoto) and Bunk room (Kyoto) go back to their normal price',
    )
    expect(server.calls('POST /discount-packages/pk-1/end')).toHaveLength(0)
    press('End package', question)

    expect(await screen.findByText(/Its rooms went back to their normal price/)).toBeTruthy()
    expect(server.calls('POST /discount-packages/pk-1/end')).toHaveLength(1)
    expect(screen.queryByRole('button', { name: /Edit package|End package/ })).toBeNull()
  })

  it('says so when someone else already ended it', async () => {
    const { server } = open('/discounts/pk-1')
    server.answer('POST /discount-packages/pk-1/end', new Failure(409))
    fireEvent.click(await screen.findByRole('button', { name: 'End package' }))
    const question = await dialog(/^End/)
    press('End package', question)
    expect(await within(question).findByText(/already ended/)).toBeTruthy()
  })
})

describe('W-07 list', () => {
  it('has one New package button when there are no packages yet', async () => {
    open('/discounts', [])
    expect(await screen.findByText('No discount packages')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'New package' })).toHaveLength(1)
  })
})

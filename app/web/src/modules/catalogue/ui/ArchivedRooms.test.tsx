import { cleanup, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { Failure, press, renderScreen, signIn, stubServer } from '@/test/screen'
import type { ArchivedRoom } from '../services/catalogueService'
import { ArchivedRoomsScreen } from './ArchivedRoomsScreen'

const LIST = 'GET /rooms/archived'
const garden: ArchivedRoom = {
  id: 'rm-1',
  name: 'Garden double',
  branchId: 'br-1',
  branchName: 'Kyoto',
  count: 1,
  coverPhotoUrl: null,
  archivedAt: '2026-12-01T03:00:00Z',
}

function open(answer: unknown) {
  const server = stubServer({ [LIST]: answer })
  renderScreen(
    [{ path: '/branches/archived', element: <ArchivedRoomsScreen /> }],
    '/branches/archived',
  )
  return server
}

beforeEach(() => {
  signIn()
  // jsdom has none; the "Load more" button does the same.
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  useSessionStore.getState().signOut()
})

describe('W-06 archived rooms', () => {
  it('shows where each room was and when it was archived, with nothing to change (PP-ROOM-S04)', async () => {
    open({ items: [garden], nextCursor: null })
    const row = (await screen.findByText('Garden double')).closest('tr')!
    expect(within(row).getByText('Kyoto')).toBeTruthy()
    expect(within(row).getByText(/1 Dec 2026/)).toBeTruthy()
    expect(within(row).queryAllByRole('button')).toHaveLength(0)
    expect(within(row).queryAllByRole('link')).toHaveLength(0)
  })

  it('loads the older rooms with the cursor from the first page', async () => {
    const server = open(({ query }: { query: Record<string, string> }) =>
      query.cursor === 'c2'
        ? { items: [{ ...garden, id: 'rm-2', name: 'Bunk room' }], nextCursor: null }
        : { items: [garden], nextCursor: 'c2' },
    )
    await screen.findByText('Garden double')
    press(/Load more/)
    expect(await screen.findByText('Bunk room')).toBeTruthy()
    expect(screen.getByText('Garden double')).toBeTruthy()
    expect(server.calls(LIST).map((call) => call.query.cursor)).toEqual([undefined, 'c2'])
  })

  it('says the archive is empty only when it is, not when the list can’t be loaded', async () => {
    open({ items: [], nextCursor: null })
    expect(await screen.findByText('The archive is empty')).toBeTruthy()
    cleanup()

    const server = open(new Failure(500))
    await screen.findByRole('button', { name: 'Try again' })
    expect(screen.queryByText('The archive is empty')).toBeNull()
    server.answer(LIST, { items: [garden], nextCursor: null })
    press('Try again')
    expect(await screen.findByText('Garden double')).toBeTruthy()
  })
})

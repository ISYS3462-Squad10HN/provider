import { cleanup, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { Failure, press, renderScreen, signIn, stubServer } from '@/test/screen'
import { ArchivedRoomsScreen } from './ArchivedRoomsScreen'

const LIST = 'GET /catalogue/JP/rooms/archived'
const KOREA = 'GET /catalogue/KR/rooms/archived'
const garden = {
  roomId: 'rm-1',
  name: 'Garden double',
  branchId: 'br-1',
  branchName: 'Kyoto',
  listedQuantity: 1,
  coverPhoto: null,
  archivedAt: '2026-12-01T03:00:00Z',
}

function open(answer: unknown, korea: unknown = []) {
  const server = stubServer({ [LIST]: answer, [KOREA]: korea })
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
    open([garden])
    const row = (await screen.findByText('Garden double')).closest('tr')!
    expect(within(row).getByText('Kyoto')).toBeTruthy()
    expect(within(row).getByText(/1 Dec 2026/)).toBeTruthy()
    expect(within(row).queryAllByRole('button')).toHaveLength(0)
    expect(within(row).queryAllByRole('link')).toHaveLength(0)
  })

  it('joins both countries, the newest first', async () => {
    const seoul = { ...garden, roomId: 'rm-2', name: 'Ondol room', branchName: 'Seoul' }
    open(
      [
        garden,
        { ...garden, roomId: 'rm-3', name: 'Old single', archivedAt: '2026-10-01T00:00:00Z' },
      ],
      [{ ...seoul, archivedAt: '2026-11-15T00:00:00Z' }],
    )
    await screen.findByText('Ondol room')
    const names = screen
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.textContent)
    expect(names.map((n) => /Garden|Ondol|Old/.exec(n!)?.[0])).toEqual(['Garden', 'Ondol', 'Old'])
  })

  it('says the archive is empty only when it is, not when the list can’t be loaded', async () => {
    open([])
    expect(await screen.findByText('The archive is empty')).toBeTruthy()
    cleanup()

    const server = open([], new Failure(500))
    await screen.findByRole('button', { name: 'Try again' })
    expect(screen.queryByText('The archive is empty')).toBeNull()
    server.answer(LIST, [garden])
    server.answer(KOREA, [])
    press('Try again')
    expect(await screen.findByText('Garden double')).toBeTruthy()
  })
})

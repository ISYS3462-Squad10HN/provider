import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { PageHeader } from './PageHeader'
import { PageMessage } from './PageMessage'

afterEach(cleanup)

it('names the browser tab after the page, and drops the name when the page closes', () => {
  const { rerender, unmount } = render(<PageHeader key="a" title="Bookings" />)
  expect(document.title).toBe('Bookings | RoomScanner Provider Portal')
  rerender(<PageHeader key="b" title="Kyoto Gion" />)
  expect(document.title).toBe('Kyoto Gion | RoomScanner Provider Portal')
  unmount()
  expect(document.title).toBe('RoomScanner Provider Portal')
})

it('uses a full-page message as the name, but not one inside a page', () => {
  render(<PageMessage picture={null} title="Page not found" />)
  expect(document.title).toBe('Page not found | RoomScanner Provider Portal')
  cleanup()
  render(
    <>
      <PageHeader title="Archived rooms" />
      <PageMessage picture={null} title="Back in a moment" level={2} />
    </>,
  )
  expect(document.title).toBe('Archived rooms | RoomScanner Provider Portal')
})

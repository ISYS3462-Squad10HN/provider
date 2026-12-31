import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { CopyButton } from './CopyButton'

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('copies the whole value, and says so for a moment', async () => {
  let done = () => {}
  const writeText = vi.fn(() => new Promise<void>((resolve) => (done = resolve)))
  vi.stubGlobal('navigator', { clipboard: { writeText } })
  render(<CopyButton value="bk-0001-aiko" label="Copy booking ID" />)
  fireEvent.click(screen.getByRole('button', { name: 'Copy booking ID' }))
  expect(writeText).toHaveBeenCalledExactlyOnceWith('bk-0001-aiko')
  // Not before it is really copied.
  expect(screen.getByRole('status').textContent).toBe('')
  await act(async () => done())
  expect(screen.getByRole('status').textContent).toBe('Copied')
  act(() => void vi.advanceTimersByTime(1_700))
  expect(screen.getByRole('status').textContent).toBe('')
})

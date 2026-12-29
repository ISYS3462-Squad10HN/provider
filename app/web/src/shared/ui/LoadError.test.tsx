import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useLoadError } from '@/shared/http/loadError'
import { LoadError } from './LoadError'

afterEach(cleanup)

function List({ id, load }: { id: string; load: (id: string) => Promise<string> }) {
  const query = useQuery({ queryKey: ['list', id], queryFn: () => load(id), retry: false })
  const error = useLoadError(query)
  if (error) return <LoadError query={query}>Couldn’t load: {(error as Error).message}</LoadError>
  return <p>{query.data ?? 'Loading…'}</p>
}

/** `load` answers each request when the test says so. */
function open() {
  const waiting: { answer: (value: string) => void; fail: (error: Error) => void }[] = []
  const load = vi.fn(() => new Promise<string>((answer, fail) => waiting.push({ answer, fail })))
  const client = new QueryClient()
  const page = (id: string) => (
    <QueryClientProvider client={client}>
      <List id={id} load={load} />
    </QueryClientProvider>
  )
  return { load, waiting, page, ...render(page('a')) }
}
const retry = () => screen.getByRole('button', { name: 'Try again' })

describe('a page that couldn’t load', () => {
  it('keeps the pressed button, busy, until the answer comes, also when it fails again', async () => {
    const { waiting, load } = open()
    expect(screen.getByText('Loading…')).toBeTruthy()
    waiting[0].fail(new Error('first'))
    await screen.findByText('Couldn’t load: first')

    const pressed = retry()
    pressed.focus()
    fireEvent.click(pressed)
    // The words change, so a second failure is read out again.
    expect((await screen.findByRole('alert')).textContent).toContain('Trying again…')
    expect(pressed.getAttribute('aria-busy')).toBe('true')
    fireEvent.click(pressed)
    expect(load).toHaveBeenCalledTimes(2)

    waiting[1].fail(new Error('second'))
    await screen.findByText('Couldn’t load: second')
    expect(retry()).toBe(pressed)
    expect(document.activeElement).toBe(pressed)

    fireEvent.click(pressed)
    waiting[2].answer('the list')
    expect(await screen.findByText('the list')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('starts over with "Loading" for something else, or when the page is opened again', async () => {
    const { waiting, page, rerender, unmount } = open()
    waiting[0].fail(new Error('first'))
    await screen.findByText('Couldn’t load: first')
    rerender(page('b'))
    expect(screen.getByText('Loading…')).toBeTruthy()

    unmount()
    render(page('a'))
    expect(screen.getByText('Loading…')).toBeTruthy()
  })
})

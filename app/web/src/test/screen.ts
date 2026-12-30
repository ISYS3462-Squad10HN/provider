// Helpers for tests that open a whole screen. Requests go through the real HTTP client to `stubServer`, so a test
// can check what was sent, not only what a service was asked to do.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { createElement } from 'react'
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router'
import { vi } from 'vitest'
import { useSessionStore } from '@/shared/stores/sessionStore'

export interface Sent {
  /** "POST /branches" */
  call: string
  query: Record<string, string>
  body: unknown
}

type Answer = unknown | ((sent: Sent) => unknown)

/** An error answer, as the services send it. */
export class Failure {
  readonly status: number
  readonly body: unknown
  constructor(status: number, body: unknown = null) {
    this.status = status
    this.body = body
  }
}

/** The request never reached the server. */
export const OFFLINE = new TypeError('Failed to fetch')

/**
 * Answers requests by "METHOD /path"; an answer can be a value, a `Failure`, `OFFLINE`, or a function of the
 * request. Anything not listed fails the request and is named in the console, so a wrong path is easy to see.
 */
export function stubServer(answers: Record<string, Answer>) {
  const sent: Sent[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const url = new URL(input, 'http://x')
      const request: Sent = {
        call: `${init?.method ?? 'GET'} ${url.pathname.replace(/^\/api/, '')}`,
        query: Object.fromEntries(url.searchParams),
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body,
      }
      sent.push(request)
      if (!(request.call in answers)) {
        console.error(`No answer for ${request.call}`)
        return new Response(null, { status: 404 })
      }
      const given = answers[request.call]
      const answer = typeof given === 'function' ? await given(request) : given
      if (answer instanceof TypeError) throw answer
      const [status, body] =
        answer instanceof Failure ? [answer.status, answer.body] : [200, answer]
      if (body === undefined) return new Response(null, { status: 204 })
      return new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      })
    }),
  )
  return {
    sent,
    calls: (call: string) => sent.filter((s) => s.call === call),
    /** Changes an answer part-way through a test. */
    answer: (call: string, next: Answer) => {
      answers[call] = next
    },
  }
}

export function signIn(id = 'p-1') {
  useSessionStore
    .getState()
    .signIn('token', { id, email: 'reception@sakurastay.jp', companyName: 'Sakura Stay' })
}

/** `queries`: how failed requests are retried; not at all unless a test is about that. */
export function renderScreen(
  routes: RouteObject[],
  path: string,
  queries: { retry: number | false; retryDelay?: number } = { retry: false },
) {
  // jsdom has no modal dialogs: open and close the <dialog> by its attribute.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute('open')
  }
  const client = new QueryClient({ defaultOptions: { queries } })
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(createElement(QueryClientProvider, { client }, createElement(RouterProvider, { router })))
  return { router, client }
}

export const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })

/** Finds an option in a search box by typing, and chooses it. */
export async function find(label: string | RegExp, text: string, option: string | RegExp = text) {
  type(label, text)
  fireEvent.click(await screen.findByRole('option', { name: option }))
}

export const press = (name: string | RegExp, inside: HTMLElement = document.body) =>
  fireEvent.click(within(inside).getByRole('button', { name }))

/** The connection drops and comes back: everything on screen that may be out of date is asked for again. */
export const reconnect = () =>
  act(async () => {
    window.dispatchEvent(new Event('offline'))
    window.dispatchEvent(new Event('online'))
  })

/**
 * Where the save error is: true when it sits right above the form's buttons, after every field, so the person who
 * pressed Save sees it wherever the form is scrolled.
 */
export function errorIsAtTheButtons(message: string | RegExp, button: string | RegExp) {
  const error = screen.getByText(message)
  const pressed = screen.getAllByRole('button', { name: button }).at(-1)!
  const fields = pressed.closest('form')!.querySelectorAll('input, select, textarea')
  const isAfter = (a: Element, b: Element) =>
    Boolean(b.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING)
  return isAfter(error, fields[fields.length - 1]) && isAfter(pressed, error)
}

/** The open dialog with this title. */
export const dialog = (name: string | RegExp) => screen.findByRole('dialog', { name })

/**
 * A slow computer: timers of the next frame run before React has drawn the last change. For tests of what follows an
 * answer from the server; `vi.unstubAllGlobals()` puts it back.
 */
export const slowComputer = () =>
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => {
    run(0)
    return 0
  })

import { API_BASE, urls } from '@/shared/config/urls'
import { pendingSignOut } from '@/shared/stores/pendingSignOut'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { isTemporaryStatus } from './status'

export class HttpError extends Error {
  readonly status: number
  readonly body: unknown

  constructor(status: number, body: unknown) {
    super(readMessage(body) ?? `Request failed with status ${status}`)
    this.name = 'HttpError'
    this.status = status
    this.body = body
  }
}

/**
 * A request was not sent because the provider it was made for is no longer signed in (signed out, session
 * expired, or another provider signed in while a save was still running).
 */
export class SessionChangedError extends Error {
  constructor() {
    super('The provider who started this is no longer signed in')
    this.name = 'SessionChangedError'
  }
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
type QueryValue = string | number | boolean | undefined | null

interface RequestOptions {
  body?: unknown
  query?: Record<string, QueryValue>
  signal?: AbortSignal
  /**
   * The provider this request acts for. It is never sent (or resent after a token refresh) once that provider is
   * no longer the one signed in, so it can't write with someone else's session or none. Writes default to whoever
   * is signed in when they start; each step of a save that takes several requests passes the provider who
   * pressed Save.
   */
  asProvider?: string | null
}

/** The id the caller passes as `asProvider`: whoever is signed in now. */
export const signedInProviderId = () => useSessionStore.getState().provider?.id ?? null

function checkSession(options: RequestOptions) {
  if (options.asProvider === undefined) return
  if (!options.asProvider || signedInProviderId() !== options.asProvider)
    throw new SessionChangedError()
}

// Reads `message`, or `detail` from Spring's ProblemDetail answers.
function readMessage(body: unknown): string | undefined {
  if (!body || typeof body !== 'object') return undefined
  const { message, detail } = body as { message?: unknown; detail?: unknown }
  if (typeof message === 'string') return message
  if (typeof detail === 'string') return detail
  return undefined
}

/**
 * Field errors from a 400/409/422 answer, keyed by field name: `errors: [{ field, message }]` (asked of the
 * backend on PR #89). Empty when the answer has none, so the form shows the general message instead.
 */
export function fieldErrors(error: unknown): Record<string, string> {
  if (!(error instanceof HttpError) || !error.body || typeof error.body !== 'object') return {}
  const list = (error.body as { errors?: unknown }).errors
  if (!Array.isArray(list)) return {}
  const found: Record<string, string> = {}
  for (const item of list) {
    const { field, message } = (item ?? {}) as { field?: unknown; message?: unknown }
    if (typeof field === 'string' && typeof message === 'string') found[field] ??= message
  }
  return found
}

function buildUrl(path: string, query?: Record<string, QueryValue>): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value))
  }
  const qs = params.toString()
  return `${API_BASE}${path}${qs ? `?${qs}` : ''}`
}

async function readBody(response: Response): Promise<unknown> {
  if (response.status === 204) return undefined
  const text = await response.text()
  // Also application/problem+json: Spring sends every ProblemDetail (messages, field errors) with that type.
  const type = response.headers.get('content-type') ?? ''
  if (!/^application\/([\w.-]+\+)?json\s*(;|$)/i.test(type)) return text
  try {
    return JSON.parse(text) as unknown
  } catch (error) {
    // An error with an empty or cut-off body is still that error: its status must not turn into a parse failure.
    if (!response.ok) return undefined
    throw error
  }
}

async function send(method: Method, path: string, options: RequestOptions): Promise<Response> {
  const headers = new Headers({ Accept: 'application/json' })
  // The /auth/ calls are open to everyone, but the service refuses even those when the token sent along has expired,
  // and they get no refresh. So they go without it; only sign-out sends it, to have it revoked.
  const isOpen = path.startsWith('/auth/') && path !== urls.auth.logout
  const token = isOpen ? null : useSessionStore.getState().accessToken
  if (token) headers.set('Authorization', `Bearer ${token}`)

  let body: BodyInit | undefined
  if (options.body instanceof FormData) {
    body = options.body
  } else if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json')
    body = JSON.stringify(options.body)
  }

  return fetch(buildUrl(path, options.query), {
    method,
    headers,
    body,
    signal: options.signal,
    credentials: 'include',
  })
}

/**
 * What a token refresh came to: a new token; the service's refusal (the session is over); or a failure that may
 * pass (network, 5xx, 408/425/429), which says nothing about the session (work/BUGS.md 3).
 */
type Refresh = { kind: 'refreshed' } | { kind: 'refused' } | { kind: 'failed'; error: unknown }

// One refresh at a time, shared by every request that got a 401 meanwhile.
let refreshing: Promise<Refresh> | null = null

function refreshAccessToken(): Promise<Refresh> {
  // Signed out in another tab while the server couldn't be told: this tab must not keep the session going.
  if (pendingSignOut.isSet()) return Promise.resolve({ kind: 'refused' })
  refreshing ??= (async (): Promise<Refresh> => {
    try {
      const response = await fetch(buildUrl(urls.auth.refresh), {
        method: 'POST',
        credentials: 'include',
      })
      if (!response.ok) {
        if (!isTemporaryStatus(response.status)) return { kind: 'refused' }
        return { kind: 'failed', error: new HttpError(response.status, await readBody(response)) }
      }
      const data = (await response.json()) as { accessToken: string }
      useSessionStore.getState().setAccessToken(data.accessToken)
      return { kind: 'refreshed' }
    } catch (error) {
      return { kind: 'failed', error }
    } finally {
      refreshing = null
    }
  })()
  return refreshing
}

async function request<T>(method: Method, path: string, given: RequestOptions = {}): Promise<T> {
  // Every write acts for whoever is signed in when it starts, unless the caller names the provider (a save
  // made of several requests passes the one who pressed Save). So a write is never resent after a token
  // refresh under another provider's session. Sign-in and sign-up calls, with nobody signed in, stay unbound.
  const startedBy = method === 'GET' ? undefined : (signedInProviderId() ?? undefined)
  const options = given.asProvider !== undefined ? given : { ...given, asProvider: startedBy }
  checkSession(options)
  let response = await send(method, path, options)

  const isAuthCall = path.startsWith('/auth/')
  if (response.status === 401 && !isAuthCall) {
    const refresh = await refreshAccessToken()
    if (refresh.kind === 'refreshed') {
      checkSession(options)
      response = await send(method, path, options)
    } else if (refresh.kind === 'failed') {
      // The refresh couldn't be done just now: not an answer about the session. Report that failure, not the
      // 401, so the screen says "try again" instead of "signed out".
      throw refresh.error
    } else if (useSessionStore.getState().accessToken) {
      // Signed in a moment ago and the refresh was refused: the session ran out (S-03).
      useSessionStore.getState().expire()
    }
  }

  const body = await readBody(response)
  if (!response.ok) throw new HttpError(response.status, body)
  return body as T
}

/** The service is down or its circuit breaker is open (502/503/504), as opposed to a wrong request (S-02). */
export function isUnavailable(error: unknown): boolean {
  return error instanceof HttpError && [502, 503, 504].includes(error.status)
}

export const httpClient = {
  get: <T>(path: string, options?: Omit<RequestOptions, 'body'>) =>
    request<T>('GET', path, options),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>('POST', path, { ...options, body }),
  put: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>('PUT', path, { ...options, body }),
  patch: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>('PATCH', path, { ...options, body }),
  delete: <T>(path: string, options?: RequestOptions) => request<T>('DELETE', path, options),
}

// Cursor-paged list response used by every list endpoint.
export interface Page<T> {
  items: T[]
  nextCursor: string | null
}

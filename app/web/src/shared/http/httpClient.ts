import { API_BASE, urls } from '@/shared/config/urls'
import { useSessionStore } from '@/shared/stores/sessionStore'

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

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
type QueryValue = string | number | boolean | undefined | null

interface RequestOptions {
  body?: unknown
  query?: Record<string, QueryValue>
  signal?: AbortSignal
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
  const type = response.headers.get('content-type') ?? ''
  return type.includes('application/json') ? response.json() : response.text()
}

async function send(method: Method, path: string, options: RequestOptions): Promise<Response> {
  const headers = new Headers({ Accept: 'application/json' })
  const token = useSessionStore.getState().accessToken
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

// One refresh at a time, shared by every request that got a 401 meanwhile.
let refreshing: Promise<boolean> | null = null

function refreshAccessToken(): Promise<boolean> {
  refreshing ??= (async () => {
    try {
      const response = await fetch(buildUrl(urls.auth.refresh), {
        method: 'POST',
        credentials: 'include',
      })
      if (!response.ok) return false
      const data = (await response.json()) as { accessToken: string }
      useSessionStore.getState().setAccessToken(data.accessToken)
      return true
    } catch {
      return false
    } finally {
      refreshing = null
    }
  })()
  return refreshing
}

async function request<T>(method: Method, path: string, options: RequestOptions = {}): Promise<T> {
  let response = await send(method, path, options)

  const isAuthCall = path.startsWith('/auth/')
  if (response.status === 401 && !isAuthCall) {
    if (await refreshAccessToken()) {
      response = await send(method, path, options)
    } else {
      useSessionStore.getState().signOut()
    }
  }

  const body = await readBody(response)
  if (!response.ok) throw new HttpError(response.status, body)
  return body as T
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

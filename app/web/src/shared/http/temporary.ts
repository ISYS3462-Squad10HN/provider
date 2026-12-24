import { HttpError } from './httpClient'

// 4xx statuses that only mean "not now": request timeout, too early, too many requests.
const NOT_NOW = new Set([408, 425, 429])

/**
 * A failure that may pass on its own: no answer at all (network), a server error (5xx), or a "not now" 4xx
 * (408, 425, 429, e.g. the gateway rate-limiting). Keep the current state and try again; never show it as a
 * final answer.
 */
export function isTemporary(error: unknown): boolean {
  if (!(error instanceof HttpError)) return true
  return error.status >= 500 || NOT_NOW.has(error.status)
}

/** The server's definite answer about this request ("not known", "not allowed", "conflict"). */
export function isFinalAnswer(error: unknown): error is HttpError {
  return error instanceof HttpError && !isTemporary(error)
}

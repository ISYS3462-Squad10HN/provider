// 4xx statuses that only mean "not now": request timeout, too early, too many requests.
const NOT_NOW = new Set([408, 425, 429])

/** A status that may pass on its own: a server error (5xx) or a "not now" 4xx (408, 425, 429). */
export const isTemporaryStatus = (status: number) => status >= 500 || NOT_NOW.has(status)

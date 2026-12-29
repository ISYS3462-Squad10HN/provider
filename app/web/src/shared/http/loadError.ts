import { useState } from 'react'

interface Load {
  isError: boolean
  isPending: boolean
  isFetchedAfterMount: boolean
}

/**
 * The page couldn't load, and that stays true while it tries again. A query that never had data goes back to
 * "pending" on every try, so going by `isError` alone takes the message, and the button that was pressed, off the
 * screen. Check this before `isPending`.
 */
export const loadFailed = (query: Load) =>
  query.isError || (query.isPending && query.isFetchedAfterMount)

/** The error behind `loadFailed`, or null. It is kept while trying again; the query itself forgets it then. */
export function useLoadError(query: Load & { error: unknown }) {
  const [last, setLast] = useState<unknown>(null)
  if (query.error && query.error !== last) setLast(query.error)
  return loadFailed(query) ? (query.error ?? last) : null
}

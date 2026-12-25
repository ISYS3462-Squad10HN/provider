import type { ComponentType } from 'react'
import { tabStorage } from '@/shared/stores/tabStorage'

const RELOADED = 'page-reloaded'

/** The code of a page didn't arrive: a new release replaced the file, or the connection dropped. */
export class PageNotLoaded extends Error {
  constructor(cause: unknown) {
    super('The code of this page could not be loaded', { cause })
  }
}

/**
 * A page whose code is downloaded the first time its route opens, so the sign-in page does not
 * carry every screen. The router keeps the current page on screen until the new one has loaded.
 */
export const page =
  <M>(load: () => Promise<M>, pick: (module: M) => ComponentType) =>
  async () => {
    try {
      const Component = pick(await load())
      tabStorage.remove(RELOADED)
      return { Component }
    } catch (cause) {
      throw new PageNotLoaded(cause)
    }
  }

/** Already reloaded for this, and the page still didn't come: a second time on its own could go on forever. */
export const alreadyReloaded = () => tabStorage.get(RELOADED) !== null

/**
 * Gets the current release by loading the whole address again. Asks the server first: without a connection a
 * reload would swap the app for the browser's own error page. Answers false when the server can't be reached, or when
 * the app would do it `byItself` and can't remember it: that could go on forever.
 */
export async function reloadIfOnline(byItself: boolean, signal?: AbortSignal): Promise<boolean> {
  try {
    const timeout = AbortSignal.timeout(5000)
    const answer = await fetch('/', {
      cache: 'no-store',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    })
    if (!answer.ok) return false
  } catch {
    return false
  }
  const remembered = tabStorage.set(RELOADED, '1')
  if (byItself && !remembered) return false
  window.location.reload()
  return true
}

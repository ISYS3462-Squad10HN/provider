import { useEffect, useRef, useSyncExternalStore } from 'react'
import { useQueryClient, type QueryKey } from '@tanstack/react-query'
import { marketToday, msToMarketMidnight } from './day'

// One timer for the whole app, so everything on screen changes together and shares one request.
const listeners = new Set<() => void>()
let timer: ReturnType<typeof setTimeout>

const tellAll = () => listeners.forEach((changed) => changed())

function waitForMidnight() {
  timer = setTimeout(() => {
    tellAll()
    waitForMidnight()
  }, msToMarketMidnight())
}

/** Calls back at every midnight in Japan and Korea. A sleeping computer runs the timer late, so also on return. */
function onNewDay(changed: () => void) {
  if (listeners.size === 0) {
    waitForMidnight()
    document.addEventListener('visibilitychange', tellAll)
  }
  listeners.add(changed)
  return () => {
    listeners.delete(changed)
    if (listeners.size > 0) return
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', tellAll)
  }
}

/** Today in Japan and Korea; the screen is drawn again when the day changes while it is open. */
export const useMarketToday = () => useSyncExternalStore(onNewDay, marketToday)

/** Asks again for what depends on the date when the day changes while the screen is open. Returns today. */
export function useRefetchOnNewDay(queryKey: QueryKey) {
  const queryClient = useQueryClient()
  const today = useMarketToday()
  const asked = useRef(today)
  useEffect(() => {
    if (asked.current === today) return
    asked.current = today
    // Several parts of a page can use the same data: they share one request.
    void queryClient.invalidateQueries({ queryKey }, { cancelRefetch: false })
  }, [today, queryClient, queryKey])
  return today
}

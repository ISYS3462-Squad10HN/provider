import { useEffect } from 'react'

const APP = 'RoomScanner Provider Portal'

/** The browser tab's name while a page is open, so tabs and history entries can be told apart. */
export function usePageTitle(title: string | undefined) {
  useEffect(() => {
    if (!title) return
    document.title = `${title} | ${APP}`
    return () => {
      document.title = APP
    }
  }, [title])
}

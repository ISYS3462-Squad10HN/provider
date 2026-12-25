/**
 * sessionStorage that never throws. Some browsers block it (privacy settings, a full disk): then nothing is
 * remembered, and the app goes on without it.
 */
export const tabStorage = {
  get(key: string): string | null {
    try {
      return sessionStorage.getItem(key)
    } catch {
      return null
    }
  },
  /** Whether it was kept. */
  set(key: string, value: string): boolean {
    try {
      sessionStorage.setItem(key, value)
      return true
    } catch {
      return false
    }
  },
  remove(key: string) {
    try {
      sessionStorage.removeItem(key)
    } catch {
      // Blocked: there was nothing to remove.
    }
  },
}

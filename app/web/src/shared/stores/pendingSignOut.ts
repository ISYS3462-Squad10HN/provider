// Someone signed out, but the server hasn't confirmed it yet, so the refresh cookie may still work. The page can't
// delete that cookie (HttpOnly). While this is set the cookie must not be used, or the next person at a shared PC
// would be signed in as the last one. Kept in localStorage: it has to survive closing the browser, as the cookie does.
const KEY = 'sign-out-pending'

export const pendingSignOut = {
  isSet() {
    try {
      return localStorage.getItem(KEY) !== null
    } catch {
      return false // storage is blocked: nothing could be remembered
    }
  },
  set() {
    try {
      localStorage.setItem(KEY, '1')
    } catch {
      // Storage is blocked or full: signing out still works, it just can't be remembered.
    }
  },
  clear() {
    try {
      localStorage.removeItem(KEY)
    } catch {
      // As above.
    }
  },
}

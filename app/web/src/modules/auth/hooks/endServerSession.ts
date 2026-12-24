import { HttpError } from '@/shared/http/httpClient'
import { pendingSignOut } from '@/shared/stores/pendingSignOut'
import { authService } from '../services/authService'

// Long enough for a slow answer. After this the request is dropped, so a late answer can't clear the cookie of
// someone who has signed in since.
const WAIT_MS = 5000

/**
 * Ends the session on the server. Never fails: when the server can't be told, the sign-out stays pending, the
 * refresh cookie isn't used, and the next visit tells the server again.
 */
export async function endServerSession() {
  pendingSignOut.set() // first, in case the tab is closed before the answer
  try {
    await authService.signOut(AbortSignal.timeout(WAIT_MS))
    pendingSignOut.clear()
  } catch (error) {
    // 401: the server doesn't know this session any more.
    if (error instanceof HttpError && error.status === 401) pendingSignOut.clear()
  }
}

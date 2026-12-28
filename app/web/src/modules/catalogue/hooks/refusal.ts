import { HttpError } from '@/shared/http/httpClient'
import { isTemporary } from '@/shared/http/temporary'

/** Why a branch or room wasn't saved, in our words. The catalogue service's own are short and for developers. */
export function refusalMessage(error: unknown, what: 'branch' | 'room') {
  const kept = what === 'branch' ? 'Your details are still here' : 'Your changes are still here'
  if (!(error instanceof HttpError))
    return `Could not reach the server. ${kept}; check your connection and try again.`
  if (isTemporary(error)) return `The ${what} service is not responding. ${kept}; try again.`
  if (error.status === 403) return 'This account isn’t allowed to change branches and rooms.'
  if (error.status === 404)
    return what === 'branch'
      ? 'This branch is no longer there. Go back to Branches and rooms to see what you have.'
      : 'This room is no longer there. It may have been archived; go back to the branch to see its rooms.'
  if (error.status === 413) return 'A photo is too large. Each photo can be up to 5 MB.'
  // A new provider hasn't chosen a category yet: sign-up doesn't ask for one.
  if (error.status === 400 && /provider (category|profile) first/i.test(error.message))
    return 'Your profile isn’t complete yet. Open Profile, choose your category and save, then try again.'
  return error.message
}

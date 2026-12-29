import type { ReactNode } from 'react'
import { Alert } from './Alert'
import { Button } from './Button'

interface Retryable {
  isFetching: boolean
  refetch: () => unknown
}

interface RetryButtonProps {
  query: Retryable
  /** `primary` on a whole page that says so; small and quiet inside an alert. */
  variant?: 'primary' | 'secondary'
}

/** "Try again", busy until the answer comes, so it keeps the focus. Show it for as long as `loadFailed` says. */
export function RetryButton({ query, variant = 'primary' }: RetryButtonProps) {
  return (
    <Button
      variant={variant}
      size={variant === 'secondary' ? 'small' : 'medium'}
      busy={query.isFetching}
      onClick={() => void query.refetch()}
    >
      Try again
    </Button>
  )
}

interface LoadErrorProps {
  query: Retryable
  tone?: 'error' | 'warning'
  children: ReactNode
}

/** What couldn't be loaded, with Try again. The words change while it tries, so a second failure is read out too. */
export function LoadError({ query, tone = 'error', children }: LoadErrorProps) {
  return (
    <Alert tone={tone} action={<RetryButton query={query} variant="secondary" />}>
      {query.isFetching ? 'Trying again…' : children}
    </Alert>
  )
}

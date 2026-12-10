import { useEffect, useRef, type ReactNode } from 'react'
import { Alert, Button } from '@/shared/ui'
import { usePagedTable, type UsePagedTableArgs } from './usePagedTable'

interface PagedTableProps<T> extends UsePagedTableArgs<T> {
  label: string
  getRowKey: (row: T) => string
  renderRow: (row: T) => ReactNode
  emptyMessage?: string
}

// Default look on top of usePagedTable. Loads the next page when the end of the list scrolls into view,
// with a button as a fallback.
export function PagedTable<T>({
  label,
  getRowKey,
  renderRow,
  emptyMessage = 'Nothing here yet.',
  ...args
}: PagedTableProps<T>) {
  const table = usePagedTable(args)
  const sentinel = useRef<HTMLDivElement>(null)
  const { loadMore, hasMore } = table

  useEffect(() => {
    const el = sentinel.current
    if (!el || !hasMore) return
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) loadMore()
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [hasMore, loadMore])

  if (table.isLoading) {
    return (
      <ul className="paged" aria-label={label} aria-busy="true">
        {[0, 1, 2].map((i) => (
          <li key={i} className="paged__row paged__row--skeleton" />
        ))}
      </ul>
    )
  }

  if (table.isError && table.rows.length === 0) {
    return (
      <Alert
        tone="error"
        action={
          <Button variant="secondary" onClick={table.retry}>
            Try again
          </Button>
        }
      >
        Could not load {label.toLowerCase()}.
      </Alert>
    )
  }

  if (table.rows.length === 0) {
    return <p className="paged__empty">{emptyMessage}</p>
  }

  return (
    <div>
      <ul className="paged" aria-label={label}>
        {table.rows.map((row) => (
          <li key={getRowKey(row)} className="paged__row">
            {renderRow(row)}
          </li>
        ))}
      </ul>
      {hasMore ? (
        <div ref={sentinel} className="paged__more">
          <Button variant="secondary" onClick={loadMore} busy={table.isLoadingMore}>
            Load more
          </Button>
        </div>
      ) : null}
    </div>
  )
}

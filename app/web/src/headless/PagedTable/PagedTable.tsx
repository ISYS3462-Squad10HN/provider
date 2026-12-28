import { useEffect, useRef, type ReactNode } from 'react'
import { isUnavailable } from '@/shared/http/httpClient'
import { Alert, Button, ClosedSignPicture, PageMessage } from '@/shared/ui'
import styles from './PagedTable.module.css'
import { usePagedTable, type UsePagedTableArgs } from './usePagedTable'

export interface Column<T> {
  id: string
  header: string
  /** Header read by screen readers only, e.g. "Actions" over a column of buttons. */
  hideHeader?: boolean
  cell: (row: T) => ReactNode
  /** Right-aligned with even-width digits: money and counts. */
  numeric?: boolean
  /**
   * Phones: a numeric column goes to the card's top-right corner (one per table, e.g. the total).
   * Set this on any other numeric column to keep it in the card's flow.
   */
  phoneInline?: boolean
  /** Left out of the stacked cards on phones. */
  hideOnPhone?: boolean
  /** Left out on tablets and phones (1100px and below), where the table is narrow. */
  hideOnTablet?: boolean
  /** The list is sorted by this column (set by the backend); shows an arrow. */
  sorted?: 'ascending' | 'descending'
}

interface PagedTableProps<T> extends UsePagedTableArgs<T> {
  label: string
  columns: Column<T>[]
  getRowKey: (row: T) => string
  isSelected?: (row: T) => boolean
  /** Mouse convenience: the whole row opens it. Keyboard users use the link inside the row. */
  onRowClick?: (row: T) => void
  empty?: ReactNode
}

// Default look on top of usePagedTable: a table on wide screens, stacked cards on phones.
// Loads the next page when the end of the list scrolls into view, with a button as a fallback.
export function PagedTable<T>({
  label,
  columns,
  getRowKey,
  isSelected,
  onRowClick,
  empty = 'Nothing here yet.',
  ...args
}: PagedTableProps<T>) {
  const table = usePagedTable(args)
  const sentinel = useRef<HTMLDivElement>(null)
  const { loadMore, hasMore, moreFailed, refreshFailed } = table

  // Scrolling to the end loads the next page, but not after a failure: otherwise the sentinel, still in view,
  // would send the same failing request again on every re-render (PR #94 review). Try again restarts it.
  useEffect(() => {
    const el = sentinel.current
    if (!el || !hasMore || moreFailed || refreshFailed) return
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) loadMore()
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [hasMore, moreFailed, refreshFailed, loadMore])

  if (table.isError && table.rows.length === 0 && isUnavailable(table.error)) {
    // S-02: the service is down, not the request wrong. Filters and search stay as they were.
    return (
      <PageMessage
        level={2}
        picture={<ClosedSignPicture size={64} />}
        title="Back in a moment"
        action={
          <Button variant="primary" onClick={table.retry}>
            Try again
          </Button>
        }
      >
        {label} can’t be reached right now. Your data is safe; try again in a few minutes.
      </PageMessage>
    )
  }

  if (table.isError && table.rows.length === 0) {
    return (
      <Alert
        tone="error"
        action={
          <Button variant="secondary" size="small" onClick={table.retry}>
            Try again
          </Button>
        }
      >
        Couldn’t load {label.toLowerCase()}.
      </Alert>
    )
  }

  if (!table.isLoading && table.rows.length === 0) {
    // Plain text gets the default centred look; an EmptyState brings its own.
    return typeof empty === 'string' ? <div className={styles.empty}>{empty}</div> : empty
  }

  const phoneClass = (column: Column<T>) =>
    [
      column.numeric && styles.numeric,
      column.numeric && !column.phoneInline && styles.corner,
      column.hideOnPhone && styles.hideOnPhone,
      column.hideOnTablet && styles.hideOnTablet,
    ]
      .filter(Boolean)
      .join(' ') || undefined

  return (
    <div>
      <table className={styles.table} aria-label={label} aria-busy={table.isLoading || undefined}>
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={column.id}
                scope="col"
                className={phoneClass(column)}
                aria-sort={column.sorted}
              >
                {column.hideHeader ? (
                  <span className="sr-only">{column.header}</span>
                ) : (
                  column.header
                )}
                {column.sorted ? (
                  <span className={styles.sortArrow} aria-hidden="true">
                    {column.sorted === 'descending' ? '↓' : '↑'}
                  </span>
                ) : null}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.isLoading
            ? [0, 1, 2].map((i) => (
                <tr key={i} className={styles.skeletonRow}>
                  <td colSpan={columns.length}>
                    <span className={styles.skeleton} />
                  </td>
                </tr>
              ))
            : table.rows.map((row) => {
                const selected = isSelected?.(row) ?? false
                return (
                  <tr
                    key={getRowKey(row)}
                    className={[
                      styles.row,
                      onRowClick && styles.clickable,
                      selected && styles.selected,
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    aria-current={selected || undefined}
                    onClick={(event) => {
                      // Let links and buttons inside the row do their own thing.
                      if ((event.target as HTMLElement).closest('a, button')) return
                      onRowClick?.(row)
                    }}
                  >
                    {columns.map((column) => (
                      <td key={column.id} className={phoneClass(column)}>
                        {column.cell(row)}
                      </td>
                    ))}
                  </tr>
                )
              })}
        </tbody>
      </table>
      {refreshFailed ? (
        <div className={styles.moreFailed}>
          <Alert
            tone="error"
            action={
              <Button
                variant="secondary"
                size="small"
                onClick={table.retry}
                busy={table.isRefreshing}
              >
                Try again
              </Button>
            }
          >
            Couldn’t refresh {label.toLowerCase()}. Showing the last loaded rows.
          </Alert>
        </div>
      ) : null}
      {hasMore && !refreshFailed ? (
        <div ref={sentinel} className={moreFailed ? styles.moreFailed : styles.more}>
          {moreFailed ? (
            <Alert
              tone="error"
              action={
                <Button
                  variant="secondary"
                  size="small"
                  onClick={loadMore}
                  busy={table.isLoadingMore}
                >
                  Try again
                </Button>
              }
            >
              Couldn’t load more {label.toLowerCase()}. The rows above are still available.
            </Alert>
          ) : (
            <Button variant="secondary" size="small" onClick={loadMore} busy={table.isLoadingMore}>
              Load more
            </Button>
          )}
        </div>
      ) : null}
    </div>
  )
}

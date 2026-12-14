import { PagedTable, type Column } from '@/headless/PagedTable'
import { formatDate } from '@/shared/format'
import { ArchiveBoxPicture, Breadcrumbs, EmptyState, PageHeader, RoomThumb } from '@/shared/ui'
import { useArchivedRooms } from '../hooks/useBranches'
import type { ArchivedRoom } from '../services/catalogueService'
import styles from './BranchDetailScreen.module.css'

/** W-06: rooms moved to the archive. Read-only: the record and its bookings are kept (PP-ROOM-S04). */
export function ArchivedRoomsScreen() {
  const rooms = useArchivedRooms()

  const columns: Column<ArchivedRoom>[] = [
    {
      id: 'room',
      header: 'Room',
      cell: (r) => (
        <span className={styles.roomCell}>
          <RoomThumb url={r.coverPhotoUrl} />
          <span className={styles.archivedName}>{r.name}</span>
        </span>
      ),
    },
    { id: 'branch', header: 'Branch', cell: (r) => r.branchName },
    {
      id: 'count',
      header: 'Rooms',
      numeric: true,
      phoneInline: true,
      cell: (r) => (
        <>
          {r.count.toLocaleString('en')}
          <span className={styles.phoneOnly}> {r.count === 1 ? 'room' : 'rooms'}</span>
        </>
      ),
    },
    {
      id: 'archived',
      header: 'Archived',
      sorted: 'descending',
      cell: (r) => (
        <>
          <span className={styles.phoneOnly}>Archived </span>
          {formatDate(r.archivedAt)}
        </>
      ),
    },
  ]

  return (
    <div>
      <PageHeader
        title="Archived rooms"
        above={<Breadcrumbs items={[{ label: 'Branches and rooms', to: '/branches' }]} />}
        description="Rooms you archived. Their booking history is kept."
      />
      <PagedTable
        label="Archived rooms"
        queryKey={rooms.queryKey}
        loadPage={rooms.loadPage}
        columns={columns}
        getRowKey={(r) => r.id}
        empty={
          <EmptyState picture={<ArchiveBoxPicture />} title="The archive is empty">
            Rooms you archive are kept here, read-only.
          </EmptyState>
        }
      />
    </div>
  )
}

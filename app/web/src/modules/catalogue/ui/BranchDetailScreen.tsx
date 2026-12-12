import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ConfirmDialog, useConfirmDialog } from '@/headless/ConfirmDialog'
import { PagedTable, type Column } from '@/headless/PagedTable'
import { formatMoney, plural } from '@/shared/format'
import {
  Alert,
  ArchiveIcon,
  BedPicture,
  Breadcrumbs,
  Button,
  buttonClassName,
  EmptyState,
  PageHeader,
  CoinIcon,
  GlobeIcon,
  PencilIcon,
  PinIcon,
  PlusIcon,
  RoomThumb,
} from '@/shared/ui'
import { useArchiveRoom, useBranch, useBranchRooms } from '../hooks/useBranches'
import type { RoomSummary } from '../services/catalogueService'
import { BranchDialog } from './BranchDialog'
import styles from './BranchDetailScreen.module.css'
import { amenities, bedTypes, countries } from './options'

const bedLabel = (type: RoomSummary['type']) => bedTypes.find((b) => b.value === type)?.label
const amenityLabel = (value: string) => amenities.find((a) => a.value === value)?.label ?? value

/** W-04: one branch and its rooms (PP-ROOM-S02, S03), with archive (S04) and edit branch (D-07). */
export function BranchDetailScreen() {
  const { branchId = '' } = useParams()
  const branch = useBranch(branchId)
  const rooms = useBranchRooms(branchId)
  const archive = useArchiveRoom(branchId)
  const confirm = useConfirmDialog()
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const [archived, setArchived] = useState<string | null>(null)

  const crumbs = <Breadcrumbs items={[{ label: 'Branches and rooms', to: '/branches' }]} />
  const roomPath = (room: RoomSummary) =>
    `/branches/${encodeURIComponent(branchId)}/rooms/${encodeURIComponent(room.id)}/edit`
  const newRoomPath = `/branches/${encodeURIComponent(branchId)}/rooms/new`

  if (branch.isPending) {
    return (
      <>
        <PageHeader title="Branch" above={crumbs} />
        <p className={styles.loading} role="status">
          Loading branch…
        </p>
      </>
    )
  }
  if (branch.isError) {
    return (
      <>
        <PageHeader title="Branch" above={crumbs} />
        <Alert
          tone="error"
          action={
            <Button variant="secondary" size="small" onClick={() => void branch.refetch()}>
              Try again
            </Button>
          }
        >
          Couldn’t load this branch.
        </Alert>
      </>
    )
  }

  const b = branch.data
  const country = countries.find((c) => c.code === b.countryCode)?.name
  const someShared = b.sharedRoomTypes > 0
  const sharedLine =
    b.roomTypes === 0
      ? null
      : b.sharedRoomTypes === b.roomTypes
        ? `All ${plural(b.roomTypes, 'room')} shared on partner sites`
        : someShared
          ? `${b.sharedRoomTypes} of ${plural(b.roomTypes, 'room')} shared on partner sites`
          : 'No rooms shared on partner sites'

  const askArchive = (room: RoomSummary) => {
    setArchived(null)
    if (room.pendingBookings) {
      confirm.open({
        title: `${room.name} has ${plural(room.pendingBookings, 'pending booking')}`,
        message: `Approve or cancel ${room.pendingBookings === 1 ? 'it' : 'them'} first, then archive the room.`,
        confirmLabel: 'Go to bookings',
        cancelLabel: 'Close',
        onConfirm: () => navigate(`/bookings?branch=${encodeURIComponent(branchId)}`),
      })
      return
    }
    confirm.open({
      title: `Archive ${room.name}?`,
      message:
        'It’s hidden from your room lists and from customer search. Existing bookings for it stay as they are, and you can still see it under Archived rooms.',
      confirmLabel: 'Archive room',
      cancelLabel: 'Keep room',
      danger: true,
      onConfirm: async () => {
        await archive(room.id)
        setArchived(room.name)
      },
    })
  }

  const columns: Column<RoomSummary>[] = [
    {
      id: 'room',
      header: 'Room',
      cell: (r) => (
        <span className={styles.roomCell}>
          <RoomThumb url={r.coverPhotoUrl} />
          <span>
            <Link className={styles.roomName} to={roomPath(r)}>
              {r.name}
            </Link>
            {/* The header says how many are shared; only the exceptions are marked (round 16, C). */}
            {someShared && !r.onPartnerSites ? (
              <span className={styles.notShared}>Not shared</span>
            ) : null}
            <span className={styles.sub}>
              {bedLabel(r.type)}, up to {plural(r.maxGuests, 'guest')}
            </span>
          </span>
        </span>
      ),
    },
    {
      id: 'amenities',
      header: 'Amenities',
      hideOnTablet: true,
      cell: (r) =>
        r.amenities.length ? (
          r.amenities.map(amenityLabel).join(', ')
        ) : (
          <span className={styles.none}>None</span>
        ),
    },
    {
      id: 'discount',
      header: 'Premium discount',
      hideOnPhone: true,
      cell: (r) => r.discountPackageName ?? <span className={styles.none}>None</span>,
    },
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
      id: 'price',
      header: 'Price per night',
      numeric: true,
      cell: (r) => formatMoney(r.nightlyPrice, r.currency),
    },
    {
      id: 'actions',
      header: 'Actions',
      hideHeader: true,
      cell: (r) => (
        <Button
          variant="ghost"
          size="small"
          className={styles.archive}
          onClick={() => askArchive(r)}
        >
          <ArchiveIcon />
          Archive<span className="sr-only"> {r.name}</span>
        </Button>
      ),
    },
  ]

  return (
    <div>
      <PageHeader
        title={b.name}
        above={crumbs}
        description={
          // One row of facts, each with its own icon, so they don't run together (round 21 B).
          <ul className={styles.facts}>
            <li>
              <PinIcon />
              {b.address}, {b.city.name}, {country}
            </li>
            <li>
              <CoinIcon />
              Prices in {b.currency}
            </li>
            {sharedLine ? (
              <li>
                <GlobeIcon />
                {sharedLine}
              </li>
            ) : null}
          </ul>
        }
        actions={
          <>
            {/* Editing the branch is rare: a quiet link-style button, as "Archived rooms" on W-03 (round 15 B). */}
            <button type="button" className={styles.editLink} onClick={() => setEditing(true)}>
              <PencilIcon />
              Edit branch
            </button>
            {/* With no rooms, the empty state below carries the button instead. */}
            {b.roomTypes ? (
              <Link className={buttonClassName('primary')} to={newRoomPath}>
                <PlusIcon />
                Add room
              </Link>
            ) : null}
          </>
        }
      />

      {archived ? (
        <div className={styles.result}>
          <Alert tone="success">
            {archived} moved to <Link to="/branches/archived">Archived rooms</Link>.
          </Alert>
        </div>
      ) : null}

      <PagedTable
        label={`Rooms in ${b.name}`}
        queryKey={rooms.queryKey}
        loadPage={rooms.loadPage}
        columns={columns}
        getRowKey={(r) => r.id}
        onRowClick={(r) => navigate(roomPath(r))}
        empty={
          <EmptyState
            picture={<BedPicture />}
            title="No rooms in this branch yet"
            action={
              <Link className={buttonClassName('primary')} to={newRoomPath}>
                Add room
              </Link>
            }
          >
            Add a room type with its price and photos.
          </EmptyState>
        }
      />

      <BranchDialog
        open={editing}
        branch={b}
        onClose={() => setEditing(false)}
        onSaved={() => setEditing(false)}
      />
      <ConfirmDialog state={confirm} />
    </div>
  )
}

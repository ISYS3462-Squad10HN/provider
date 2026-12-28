import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ConfirmDialog, useConfirmDialog } from '@/headless/ConfirmDialog'
import { PagedTable, type Column } from '@/headless/PagedTable'
import { countryName } from '@/shared/config/countries'
import { formatMoney, plural } from '@/shared/format'
import {
  Alert,
  ArchiveButton,
  BedPicture,
  Breadcrumbs,
  Button,
  buttonClassName,
  EmptyState,
  FactList,
  PageHeader,
  CoinIcon,
  GlobeIcon,
  PencilIcon,
  PinIcon,
  PlusIcon,
  RoomThumb,
  LoadingText,
} from '@/shared/ui'
import { useArchiveRoom, useBranch, useBranchRooms, useRoomTotals } from '../hooks/useBranches'
import type { Room } from '../services/catalogueService'
import { BranchDialog } from './BranchDialog'
import styles from './BranchDetailScreen.module.css'
import { amenities, bedTypeLabel } from './options'

const amenityLabel = (value: string) => amenities.find((a) => a.value === value)?.label ?? value

/** W-04: one branch and its rooms (PP-ROOM-S02, S03), with archive (S04) and edit branch (D-07). */
export function BranchDetailScreen() {
  const { branchId = '' } = useParams()
  const branch = useBranch(branchId)
  const rooms = useBranchRooms(branchId, branch.data?.countryCode)
  const totals = useRoomTotals(branch.data)
  const archive = useArchiveRoom()
  const confirm = useConfirmDialog()
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const [archived, setArchived] = useState<string | null>(null)

  const crumbs = <Breadcrumbs items={[{ label: 'Branches and rooms', to: '/branches' }]} />
  const roomPath = (room: Room) =>
    `/branches/${encodeURIComponent(branchId)}/rooms/${encodeURIComponent(room.id)}/edit`
  const newRoomPath = `/branches/${encodeURIComponent(branchId)}/rooms/new`

  if (branch.isPending) {
    return (
      <>
        <PageHeader title="Branch" above={crumbs} />
        <LoadingText>Loading branch…</LoadingText>
      </>
    )
  }
  // Only when it never loaded: a failed refresh must not close the edit dialog and lose what was typed.
  if (branch.isLoadingError) {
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
  const country = countryName(b.countryCode)
  // Not known while the rooms load, or when they can't be loaded: then nothing is claimed about them.
  const { roomTypes = 0, sharedRoomTypes = 0 } = totals.data ?? {}
  const someShared = sharedRoomTypes > 0
  const sharedLine =
    roomTypes === 0
      ? null
      : sharedRoomTypes === roomTypes
        ? `All ${plural(roomTypes, 'room')} shared on partner sites`
        : someShared
          ? `${sharedRoomTypes} of ${plural(roomTypes, 'room')} shared on partner sites`
          : 'No rooms shared on partner sites'

  const sayPending = (room: Room) =>
    confirm.open({
      title: `${room.name} has pending bookings`,
      message: 'Approve or cancel them first, then archive the room.',
      confirmLabel: 'Go to bookings',
      cancelLabel: 'Close',
      onConfirm: () => navigate(`/bookings?branch=${encodeURIComponent(branchId)}`),
    })

  const askArchive = (room: Room) => {
    setArchived(null)
    confirm.open({
      title: `Archive ${room.name}?`,
      message:
        'It’s hidden from your room lists and from customer search. Existing bookings for it stay as they are, and you can still see it under Archived rooms.',
      confirmLabel: 'Archive room',
      cancelLabel: 'Keep room',
      danger: true,
      onConfirm: async () => {
        const result = await archive(b.countryCode, room.id)
        if (result === 'ARCHIVED') setArchived(room.name)
        // Once this question has closed: the dialog shows one at a time.
        else setTimeout(() => sayPending(room))
      },
    })
  }

  const columns: Column<Room>[] = [
    {
      id: 'room',
      header: 'Room',
      cell: (r) => (
        <span className={styles.roomCell}>
          <RoomThumb url={r.photos[0]?.url ?? null} />
          <span>
            <Link className={styles.roomName} to={roomPath(r)}>
              {r.name}
            </Link>
            {/* The header says how many are shared; only the exceptions are marked (round 16, C). */}
            {someShared && !r.onPartnerSites ? (
              <span className={styles.notShared}>Not shared</span>
            ) : null}
            <span className={styles.sub}>
              {bedTypeLabel(r.type)}, up to {plural(r.maxGuests, 'guest')}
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
      cell: (r) => rooms.packageName(r) ?? <span className={styles.none}>None</span>,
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
        <ArchiveButton className={styles.archive} onClick={() => askArchive(r)}>
          Archive<span className="sr-only"> {r.name}</span>
        </ArchiveButton>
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
          <FactList
            facts={[
              { icon: <PinIcon />, text: `${b.address}, ${b.city.name}, ${country}` },
              { icon: <CoinIcon />, text: `Prices in ${b.currency}` },
              ...(sharedLine ? [{ icon: <GlobeIcon />, text: sharedLine }] : []),
            ]}
          />
        }
        actions={
          <>
            {/* Editing the branch is rare: a quiet link-style button, as "Archived rooms" on W-03 (round 15 B). */}
            <Button variant="quiet" onClick={() => setEditing(true)}>
              <PencilIcon />
              Edit branch
            </Button>
            {/* With no rooms, the empty state below carries the button instead. */}
            {roomTypes || totals.isLoadingError ? (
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
                <PlusIcon />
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

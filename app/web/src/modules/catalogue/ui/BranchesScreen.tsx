import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { usePendingCount } from '@/modules/bookings'
import { countryName } from '@/shared/config/countries'
import { plural } from '@/shared/format'
import { loadFailed } from '@/shared/http/loadError'
import {
  ArchiveIcon,
  Button,
  BuildingPicture,
  LoadError,
  buttonClassName,
  EmptyState,
  ImageWithFallback,
  PageHeader,
  PlusIcon,
} from '@/shared/ui'
import { useBranchList, useRoomTotals } from '../hooks/useBranches'
import type { Branch } from '../services/catalogueService'
import { BranchDialog } from './BranchDialog'
import styles from './BranchesScreen.module.css'

/** Same as the room list's empty photo: grey box, thin outline, a line icon (here a building). */
function EmptyPhoto({ children }: { children: string }) {
  return (
    <span className={`${styles.photo} ${styles.missing}`}>
      <svg viewBox="0 0 24 24" width="32" height="32" aria-hidden="true">
        <path d="M4 20V6.5A1.5 1.5 0 0 1 5.5 5H13a1.5 1.5 0 0 1 1.5 1.5V20M14.5 10h4A1.5 1.5 0 0 1 20 11.5V20M2.5 20h19M7.5 8.5h1M10.5 8.5h1M7.5 11.5h1M10.5 11.5h1M7.5 14.5h1M10.5 14.5h1M17 13.5h.5M17 16.5h.5M8.5 20v-2.5h2V20" />
      </svg>
      {children}
    </span>
  )
}

/** One branch. Its rooms and waiting bookings load on their own, so the names are there at once. */
function BranchTile({ branch: b }: { branch: Branch }) {
  const { data: rooms, isLoadingError } = useRoomTotals(b)
  const pending = usePendingCount(b.id)

  return (
    <li className={styles.tile}>
      {rooms?.coverPhotoUrl ? (
        <ImageWithFallback
          className={styles.photo}
          src={rooms.coverPhotoUrl}
          alt=""
          loading="lazy"
          fallback={<EmptyPhoto>Photo didn’t load</EmptyPhoto>}
        />
      ) : rooms ? (
        <EmptyPhoto>No room photos yet</EmptyPhoto>
      ) : (
        <span className={styles.photo} />
      )}
      <h2 className={styles.name}>
        {/* Stretched over the whole tile; the pending link sits above it. */}
        <Link className={styles.open} to={`/branches/${encodeURIComponent(b.id)}`}>
          {b.name}
        </Link>
      </h2>
      <p className={styles.address}>
        {b.address}, {b.city.name}, {countryName(b.countryCode)}
      </p>
      <p className={styles.rooms}>
        {/* Not known is not the same as none. */}
        {!rooms
          ? isLoadingError
            ? 'Couldn’t load its rooms'
            : 'Loading rooms…'
          : rooms.roomTypes
            ? `${plural(rooms.roomTypes, 'room type')}, ${plural(rooms.roomCount, 'room')}`
            : 'No rooms yet'}
      </p>
      {pending ? (
        <Link
          className={`${styles.pending} tap-area`}
          to={`/bookings?branch=${encodeURIComponent(b.id)}`}
        >
          <span className={styles.count}>{pending}</span>{' '}
          <span className={styles.pendingText}>
            {pending === 1 ? 'booking waits' : 'bookings wait'} for approval
          </span>
        </Link>
      ) : null}
    </li>
  )
}

/** W-03: the provider's branches, each one property at one address (PP-ROOM-S01). */
export function BranchesScreen() {
  const branches = useBranchList()
  const navigate = useNavigate()
  const [adding, setAdding] = useState(false)

  const addButton = (
    <Button onClick={() => setAdding(true)}>
      <PlusIcon />
      Add branch
    </Button>
  )

  let body
  if (loadFailed(branches)) {
    body = <LoadError query={branches}>Couldn’t load your branches.</LoadError>
  } else if (!branches.data) {
    body = (
      <ul className={styles.grid} aria-busy="true" aria-label="Loading branches">
        {[0, 1, 2].map((i) => (
          <li key={i} className={styles.skeleton}>
            <span className={styles.photo} />
            <span className={styles.lineWide} />
            <span className={styles.line} />
          </li>
        ))}
      </ul>
    )
  } else if (branches.data.length === 0) {
    body = (
      <EmptyState picture={<BuildingPicture />} title="Add your first branch" action={addButton}>
        A branch is one property: its name, city and address.
      </EmptyState>
    )
  } else {
    body = (
      <ul className={styles.grid}>
        {branches.data.map((b) => (
          <BranchTile key={b.id} branch={b} />
        ))}
      </ul>
    )
  }

  const hasBranches = Boolean(branches.data?.length)

  return (
    <div>
      <PageHeader
        title="Branches and rooms"
        actions={
          // A new provider has nothing archived yet, and the empty state carries Add branch.
          hasBranches ? (
            <>
              {/* A place to go, not an action: a link, so the one button is Add branch. */}
              <Link className={buttonClassName('quiet')} to="/branches/archived">
                <ArchiveIcon />
                Archived rooms
              </Link>
              {addButton}
            </>
          ) : null
        }
      />
      {body}
      <BranchDialog
        open={adding}
        onClose={() => setAdding(false)}
        onSaved={(branch) => {
          setAdding(false)
          navigate(`/branches/${encodeURIComponent(branch.id)}`)
        }}
      />
    </div>
  )
}

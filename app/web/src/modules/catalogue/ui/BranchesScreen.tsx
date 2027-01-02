import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { usePendingCount } from '@/modules/bookings'
import { countries, countryName } from '@/shared/config/countries'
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
  TextField,
} from '@/shared/ui'
import { useBranchList, useRoomsForBranchSearch, useRoomTotals } from '../hooks/useBranches'
import type { Branch, Room } from '../services/catalogueService'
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
function BranchTile({ branch: b, matches }: { branch: Branch; matches: Room[] }) {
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
      <h3 className={styles.name}>
        {/* Stretched over the whole tile; the pending link sits above it. */}
        <Link className={styles.open} to={`/branches/${encodeURIComponent(b.id)}`}>
          {b.name}
        </Link>
      </h3>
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
      {matches.length ? (
        <ul className={styles.roomMatches} aria-label={`Matching rooms in ${b.name}`}>
          {matches.map((room) => (
            <li key={room.id}>
              <Link
                to={`/branches/${encodeURIComponent(b.id)}/rooms/${encodeURIComponent(room.id)}/edit`}
              >
                {room.name}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {pending ? (
        <Link
          className={`${styles.pending} tap-area`}
          to={`/bookings?branch=${encodeURIComponent(b.id)}`}
        >
          <span className={styles.count}>{pending}</span>{' '}
          <span className={styles.pendingText}>
            {pending === 1 ? 'pending booking' : 'pending bookings'}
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
  const [text, setText] = useState('')
  const term = text.trim().toLocaleLowerCase()
  const branchList = branches.data ?? []
  const roomsForSearch = useRoomsForBranchSearch(branchList, Boolean(term))
  const matches = branchList.flatMap((branch, index) => {
    const rooms = term
      ? (roomsForSearch[index]?.data ?? []).filter((room) =>
          room.name.toLocaleLowerCase().includes(term),
        )
      : []
    const branchMatch = [
      branch.name,
      branch.address,
      branch.city.name,
      countryName(branch.countryCode),
    ].some((entry) => entry.toLocaleLowerCase().includes(term))
    return branchMatch || rooms.length ? [{ branch, rooms }] : []
  })
  const searchingRooms =
    Boolean(term) && roomsForSearch.some((query) => query.isPending && query.isFetching)
  const incomplete = Boolean(term) && roomsForSearch.some((query) => query.isError && !query.data)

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
      <>
        {searchingRooms ? <p role="status">Looking for matching rooms…</p> : null}
        {incomplete ? (
          <p role="status">
            Some rooms couldn’t be searched.{' '}
            <button
              type="button"
              onClick={() => {
                roomsForSearch
                  .filter((query) => query.isError)
                  .forEach((query) => void query.refetch())
              }}
            >
              Try again
            </button>
          </p>
        ) : null}
        {matches.length ? (
          <div className={styles.groups}>
            {countries.map(({ code, name }) => {
              const group = matches.filter(({ branch }) => branch.countryCode === code)
              return group.length ? (
                <section key={code} aria-label={name}>
                  <h2 className={styles.country}>{name}</h2>
                  <ul className={styles.grid}>
                    {group.map(({ branch, rooms }) => (
                      <BranchTile key={branch.id} branch={branch} matches={rooms} />
                    ))}
                  </ul>
                </section>
              ) : null
            })}
          </div>
        ) : !searchingRooms && !incomplete ? (
          <p role="status">No branches or rooms match your search.</p>
        ) : null}
      </>
    )
  }

  const hasBranches = Boolean(branches.data?.length)

  return (
    <div>
      <PageHeader
        title="Branches"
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
      {hasBranches ? (
        <section className={styles.search} aria-label="Search branches and rooms">
          <TextField
            type="search"
            label="Search your branches and rooms"
            value={text}
            onChange={(event) => setText(event.target.value)}
            hint="Matches branch names, locations and room names in your own catalogue."
          />
          <Link className={`${styles.globalSearch} tap-area`} to="/room-search">
            Search all providers
          </Link>
        </section>
      ) : (
        <Link className="tap-area" to="/room-search">
          Search all providers
        </Link>
      )}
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

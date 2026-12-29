import { useEffect, useMemo } from 'react'
import { useParams, useSearchParams } from 'react-router'
import { countryName } from '@/shared/config/countries'
import { formatDate, formatMoney, plural } from '@/shared/format'
import { HttpError, isUnavailable } from '@/shared/http/httpClient'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { loadFailed, useLoadError } from '@/shared/http/loadError'
import {
  Alert,
  BedIcon,
  BedPicture,
  BuildingIcon,
  DoorIcon,
  LoadError,
  PinIcon,
  Breadcrumbs,
  Button,
  ClosedSignPicture,
  EmptyState,
  LoadingText,
  PageHeader,
  PageLink,
  PageMessage,
  RetryButton,
  SignpostPicture,
} from '@/shared/ui'
import {
  useOwnComments,
  useProviderRatings,
  useProviderRooms,
  useToday,
} from '../hooks/useRoomSearch'
import type { ProviderRoom, Stay } from '../services/catalogueService'
import { amenities, bedTypeLabel, categoryLabel } from './options'
import { PhotoStepper } from './PhotoStepper'
import { ProviderLogo } from './ProviderLogo'
import styles from './ProviderRoomsScreen.module.css'
import { draftFromParams, stayText, validateSearch } from './searchRules'

/** W-13: one provider's rooms for W-12's stay, and its ratings. Read-only (PP-SEARCH-S02, S03). */
export function ProviderRoomsScreen() {
  const { providerId = '' } = useParams()
  const [params] = useSearchParams()
  const ownId = useSessionStore((s) => s.provider?.id)
  const today = useToday()
  const stay = useMemo(() => stayFrom(params, today), [params, today])
  const city = params.get('city') ?? ''
  const rooms = useProviderRooms(providerId, stay, city)
  const error = useLoadError(rooms)
  const backTo = `/room-search?${params.toString()}`

  // A new page: start at the top, not where the results list was scrolled to. Braces: newer browsers return a
  // promise from scrollTo, which React would take for a cleanup function.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [providerId])

  const crumbs = <Breadcrumbs items={[{ label: 'Room search', to: backTo }]} />

  if (!stay || !city)
    return (
      <PageMessage
        picture={<SignpostPicture />}
        title="Choose a city and dates first"
        action={<PageLink to={backTo}>Back to Room search</PageLink>}
      >
        Choose a city, dates, and guests to see which rooms are free.
      </PageMessage>
    )

  if (error) {
    if (error instanceof HttpError && error.status === 404)
      return (
        <PageMessage
          picture={<SignpostPicture />}
          title="This provider isn't listed any more"
          action={<PageLink to={backTo}>Back to Room search</PageLink>}
        >
          It may have closed its account or moved its rooms.
        </PageMessage>
      )
    return (
      <div>
        <PageHeader title="Provider" above={crumbs} />
        {isUnavailable(error) ? (
          <PageMessage
            level={2}
            picture={<ClosedSignPicture />}
            title="Back in a moment"
            action={<RetryButton query={rooms} />}
          >
            Room search can't be reached right now. Try again in a few minutes.
          </PageMessage>
        ) : (
          <LoadError query={rooms}>The rooms didn't load.</LoadError>
        )}
      </div>
    )
  }

  if (!rooms.data)
    return (
      <div>
        <PageHeader title="Provider" above={crumbs} />
        <LoadingText>Loading rooms…</LoadingText>
      </div>
    )

  const provider = rooms.data
  const isYou = provider.providerId === ownId
  // One branch in the city: its address goes in the header. More than one: each room shows its own.
  const addresses = [...new Set(provider.rooms.map((room) => room.branchAddress))]
  const oneAddress = addresses.length === 1 ? addresses[0] : null

  return (
    <div>
      <div className={styles.head}>
        <ProviderLogo name={provider.providerName} logoUrl={provider.logoUrl} size="large" />
        <PageHeader
          title={provider.providerName}
          above={crumbs}
          description={
            <span className={styles.headFacts}>
              <span className={styles.fact}>
                <BuildingIcon />
                {categoryLabel(provider.category)}
              </span>
              <span className={styles.fact}>
                <PinIcon />
                {oneAddress ? `${oneAddress}, ` : null}
                {provider.city}, {countryName(provider.countryCode)}
              </span>
            </span>
          }
        />
      </div>

      {isYou ? (
        <p className={styles.own}>
          This is your own listing, as customers see it.{' '}
          <PageLink to="/branches">Change your rooms</PageLink>
        </p>
      ) : null}

      <section className={styles.section} aria-labelledby="rooms-title">
        <h2 id="rooms-title" className={styles.sectionTitle}>
          Available rooms
        </h2>
        {/* The search the rooms are for, apart from the provider's own details above. */}
        <p className={styles.forStay}>
          For your stay: <strong>{stayText(stay)}</strong>
        </p>
        {provider.rooms.length === 0 ? (
          <EmptyState picture={<BedPicture />} title="No rooms free for these dates">
            Try other dates in Room search.
          </EmptyState>
        ) : (
          <ul className={styles.rooms}>
            {provider.rooms.map((room) => (
              <li key={room.id}>
                <RoomTile room={room} showAddress={!oneAddress} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={styles.section} aria-labelledby="ratings-title">
        <h2 id="ratings-title" className={styles.sectionTitle}>
          Ratings
        </h2>
        <Ratings providerId={provider.providerId} />
        {/* The Customer Portal shares comments only with the provider they are about. */}
        {isYou ? (
          <>
            <h3 className={styles.commentsTitle}>Comments</h3>
            <PartnerComments providerId={provider.providerId} />
          </>
        ) : null}
      </section>
    </div>
  )
}

/** The stay from W-12's search in the URL, or null when it's missing or wrong (a hand-made link). */
function stayFrom(params: URLSearchParams, today: string): Stay | null {
  const draft = draftFromParams(params, today)
  const errors = validateSearch({ ...draft, cityId: draft.cityId || 'any' }, today)
  const { checkIn, checkOut, adults, children, rooms } = errors
  if (checkIn || checkOut || adults || children || rooms) return null
  return {
    checkIn: draft.checkIn,
    checkOut: draft.checkOut,
    adults: Number(draft.adults),
    children: Number(draft.children),
    rooms: Number(draft.rooms),
  }
}

function RoomTile({ room, showAddress }: { room: ProviderRoom; showAddress: boolean }) {
  const offered = amenities.filter((option) => room.amenities.includes(option.value))
  return (
    <article className={styles.room}>
      <PhotoStepper photos={room.photos} roomName={room.name} />
      <div className={styles.roomHead}>
        <h3 className={styles.roomName}>{room.name}</h3>
        <p className={styles.price}>
          <strong>{formatMoney(room.nightlyPrice, room.currency)}</strong> / night
        </p>
      </div>
      {showAddress ? (
        <p className={styles.fact}>
          <PinIcon />
          {room.branchAddress}
        </p>
      ) : null}
      <p className={styles.fact}>
        <BedIcon />
        {bedTypeLabel(room.type)}
      </p>
      {offered.length > 0 ? (
        <p className={styles.amenities}>
          {offered.map((option) => (
            <span key={option.value} className={`${styles.fact} ${styles.amenity}`}>
              {option.icon}
              {option.label}
            </span>
          ))}
        </p>
      ) : null}
      <p className={`${styles.fact} ${room.freeCount > 0 ? styles.free : styles.none}`}>
        <DoorIcon />
        {room.freeCount > 0
          ? `${room.freeCount} of ${plural(room.totalCount, 'room')} free for these dates`
          : 'None free for these dates'}
      </p>
    </article>
  )
}

function Ratings({ providerId }: { providerId: string }) {
  const query = useProviderRatings(providerId)
  const ratings = query.data
  if (!ratings)
    return loadFailed(query) ? (
      <LoadError query={query}>The ratings didn't load.</LoadError>
    ) : (
      <LoadingText>Loading ratings…</LoadingText>
    )
  if (ratings.overall === null || ratings.count === 0)
    return <p className={styles.quiet}>No reviews yet.</p>
  const criteria = [
    { label: 'Service', value: ratings.service },
    { label: 'Friendliness', value: ratings.friendliness },
    { label: 'Room', value: ratings.room },
  ]
  return (
    <div className={styles.ratings}>
      <p className={styles.overall}>
        <span className={styles.score}>{ratings.overall.toFixed(1)}</span>
        <span>out of 5, from {plural(ratings.count, 'review')}</span>
      </p>
      <dl className={styles.criteria}>
        {criteria.map(({ label, value }) => (
          <div key={label} className={styles.criterion}>
            <dt>{label}</dt>
            <dd>
              <span className={styles.bar} aria-hidden="true">
                <span style={{ width: `${((value ?? 0) / 5) * 100}%` }} />
              </span>
              {value === null ? 'None yet' : value.toFixed(1)}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

export function PartnerComments({ providerId }: { providerId: string }) {
  const query = useOwnComments(providerId)
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = query
  if (!query.data)
    return loadFailed(query) ? (
      <LoadError query={query}>The comments didn't load.</LoadError>
    ) : (
      <LoadingText>Loading comments…</LoadingText>
    )

  const comments = query.data.pages.flatMap((page) => page.items)
  return (
    <>
      {comments.length === 0 ? (
        <p className={styles.quiet}>
          {hasNextPage ? 'The reviews so far have only stars.' : 'No comments shared yet.'}
        </p>
      ) : (
        <ul className={styles.comments}>
          {comments.map((comment, i) => (
            // Comments have no ID, and only get added at the end.
            <li key={i}>
              <p className={styles.commentText}>{comment.text}</p>
              <p className={styles.commentDate}>{formatDate(comment.createdAt)}</p>
            </li>
          ))}
        </ul>
      )}
      {isFetchNextPageError ? (
        <Alert
          tone="error"
          action={
            <Button
              variant="secondary"
              size="small"
              busy={isFetchingNextPage}
              onClick={() => void fetchNextPage()}
            >
              Try again
            </Button>
          }
        >
          More comments didn't load.
        </Alert>
      ) : hasNextPage ? (
        <Button
          className={styles.moreComments}
          variant="secondary"
          busy={isFetchingNextPage}
          onClick={() => void fetchNextPage()}
        >
          Show more comments
        </Button>
      ) : null}
    </>
  )
}

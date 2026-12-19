import { useEffect, useMemo } from 'react'
import { useParams, useSearchParams } from 'react-router'
import { formatDate, formatMoney, plural } from '@/shared/format'
import { HttpError, isUnavailable } from '@/shared/http/httpClient'
import { useSessionStore } from '@/shared/stores/sessionStore'
import {
  Alert,
  BedPicture,
  Breadcrumbs,
  Button,
  ClosedSignPicture,
  EmptyState,
  LoadingText,
  PageHeader,
  PageLink,
  PageMessage,
  SignpostPicture,
} from '@/shared/ui'
import { useProviderRooms, useToday } from '../hooks/useRoomSearch'
import type {
  ProviderRatings,
  ProviderRoom,
  RatingComment,
  Stay,
} from '../services/catalogueService'
import { amenityLabel, bedTypeLabel, categoryLabel, countryName } from './options'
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
  const rooms = useProviderRooms(providerId, stay, params.get('city') ?? '')
  const backTo = `/room-search?${params.toString()}`

  // A new page: start at the top, not where the results list was scrolled to. Braces: newer browsers return a
  // promise from scrollTo, which React would take for a cleanup function.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [providerId])

  const crumbs = <Breadcrumbs items={[{ label: 'Room search', to: backTo }]} />

  if (!stay)
    return (
      <PageMessage
        picture={<SignpostPicture />}
        title="Choose the dates first"
        action={<PageLink to={backTo}>Back to Room search</PageLink>}
      >
        This link has no dates or guests, so we can't say which rooms are free.
      </PageMessage>
    )

  if (rooms.isPending)
    return (
      <div>
        <PageHeader title="Provider" above={crumbs} />
        <LoadingText>Loading rooms…</LoadingText>
      </div>
    )

  if (rooms.isError) {
    if (rooms.error instanceof HttpError && rooms.error.status === 404)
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
        {isUnavailable(rooms.error) ? (
          <PageMessage
            level={2}
            picture={<ClosedSignPicture />}
            title="Back in a moment"
            action={<Button onClick={() => void rooms.refetch()}>Try again</Button>}
          >
            Room search can't be reached right now. Try again in a few minutes.
          </PageMessage>
        ) : (
          <Alert
            tone="error"
            action={
              <Button variant="secondary" size="small" onClick={() => void rooms.refetch()}>
                Try again
              </Button>
            }
          >
            The rooms didn't load.
          </Alert>
        )}
      </div>
    )
  }

  const provider = rooms.data
  const isYou = provider.providerId === ownId

  return (
    <div>
      <div className={styles.head}>
        <ProviderLogo name={provider.providerName} logoUrl={provider.logoUrl} size="large" />
        <PageHeader
          title={provider.providerName}
          above={crumbs}
          description={`${categoryLabel(provider.category)} · ${provider.city}, ${countryName(provider.countryCode)} · ${stayText(stay)}`}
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
        {provider.rooms.length === 0 ? (
          <EmptyState picture={<BedPicture />} title="No rooms free for these dates">
            Try other dates in Room search.
          </EmptyState>
        ) : (
          <ul className={styles.rooms}>
            {provider.rooms.map((room) => (
              <li key={room.id}>
                <RoomTile room={room} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={styles.section} aria-labelledby="ratings-title">
        <h2 id="ratings-title" className={styles.sectionTitle}>
          Ratings
        </h2>
        <Ratings ratings={provider.ratings} />
        <h3 className={styles.commentsTitle}>Comments</h3>
        <Comments comments={provider.comments} />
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

function RoomTile({ room }: { room: ProviderRoom }) {
  const facts = [bedTypeLabel(room.type), room.amenities.map(amenityLabel).join(', ')].filter(
    Boolean,
  )
  return (
    <article className={styles.room}>
      <PhotoStepper photos={room.photos} roomName={room.name} />
      <h3 className={styles.roomName}>{room.name}</h3>
      <p className={styles.price}>
        <strong>{formatMoney(room.nightlyPrice, room.currency)}</strong> / night
      </p>
      <p className={styles.facts}>{facts.join(' · ')}</p>
      <p className={room.freeCount > 0 ? styles.free : styles.none}>
        {room.freeCount > 0
          ? `${room.freeCount} of ${plural(room.totalCount, 'room')} free for these dates`
          : 'None free for these dates'}
      </p>
    </article>
  )
}

function Ratings({ ratings }: { ratings: ProviderRatings | null }) {
  if (!ratings) return <p className={styles.quiet}>No reviews yet.</p>
  const criteria = [
    { label: 'Service', value: ratings.service },
    { label: 'Friendliness', value: ratings.friendliness },
    { label: 'Room', value: ratings.room },
  ]
  return (
    <div className={styles.ratings}>
      <p className={styles.overall}>
        <span className={styles.score}>{ratings.overall.toFixed(1)}</span>
        <span>out of 5 · {plural(ratings.count, 'review')}</span>
      </p>
      <dl className={styles.criteria}>
        {criteria.map(({ label, value }) => (
          <div key={label} className={styles.criterion}>
            <dt>{label}</dt>
            <dd>
              <span className={styles.bar} aria-hidden="true">
                <span style={{ width: `${(value / 5) * 100}%` }} />
              </span>
              {value.toFixed(1)}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function Comments({ comments }: { comments: RatingComment[] }) {
  if (comments.length === 0) return <p className={styles.quiet}>No comments shared yet.</p>
  return (
    <ul className={styles.comments}>
      {comments.map((comment) => (
        <li key={comment.id}>
          <p className={styles.commentText}>{comment.text}</p>
          <p className={styles.commentDate}>{formatDate(comment.createdAt)}</p>
        </li>
      ))}
    </ul>
  )
}

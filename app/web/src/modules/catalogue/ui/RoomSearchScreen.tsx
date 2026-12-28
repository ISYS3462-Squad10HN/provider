import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useLocation, useNavigationType, useSearchParams } from 'react-router'
import { plural } from '@/shared/format'
import { HttpError, isUnavailable } from '@/shared/http/httpClient'
import { useSessionStore } from '@/shared/stores/sessionStore'
import {
  Alert,
  Button,
  ClosedSignPicture,
  EmptyState,
  LoadingText,
  MagnifierPicture,
  PageHeader,
  PageMessage,
  SignpostPicture,
} from '@/shared/ui'
import { tabStorage } from '@/shared/stores/tabStorage'
import { useRoomSearch, useSearchCities, useToday } from '../hooks/useRoomSearch'
import { RoomSearchForm } from './RoomSearchForm'
import { usePartnerRatings } from '../hooks/useRoomSearch'
import styles from './RoomSearchScreen.module.css'
import { draftFromParams, draftToParams, filterCount, toQuery } from './searchRules'
import { SearchResultCard } from './SearchResultCard'

/** The search sits in the URL, so Back from a provider (W-13) and reloads come back to the same results. */
export function RoomSearchScreen() {
  const [params, setParams] = useSearchParams()
  const today = useToday()
  const cities = useSearchCities()
  const results = useRef<HTMLDivElement>(null)
  const justSearched = useRef(false)
  const draft = useMemo(() => draftFromParams(params, today), [params, today])

  const countryOf = (cityId: string) =>
    cities.groups.find((group) => group.cities.some((city) => city.id === cityId))?.countryCode
  const query = toQuery(draft, today, countryOf)
  // A city in the URL that isn't in the list: the market isn't covered (ERR_INVALID_LOCATION).
  const unknownCity =
    !cities.isPending && !cities.isError && draft.cityId !== '' && !countryOf(draft.cityId)

  // After pressing Search the answer comes into view and takes the focus: the filters can fill the whole window.
  const onAnswer = useCallback(() => {
    const area = results.current
    if (!justSearched.current || !area) return
    justSearched.current = false
    area.focus({ preventScroll: true })
    if (area.getBoundingClientRect().top > window.innerHeight * 0.6) area.scrollIntoView()
  }, [])

  return (
    <div>
      <PageHeader title="Room search" description="Search rooms across all providers" />
      <RoomSearchForm
        // Start the form again when the URL's search changes (Back/Forward), not on every keystroke.
        key={params.toString()}
        initial={draft}
        cityGroups={cities.groups}
        citiesPending={cities.isPending}
        today={today}
        onSearch={(next) => {
          justSearched.current = true
          setParams(draftToParams(next))
        }}
      />
      {cities.isError ? (
        <Alert
          tone="error"
          action={
            <Button variant="secondary" size="small" onClick={cities.refetch}>
              Try again
            </Button>
          }
        >
          The list of cities didn't load.
        </Alert>
      ) : unknownCity ? (
        <NotCovered />
      ) : query ? (
        <div ref={results} className={styles.results} tabIndex={-1}>
          <Results
            query={query}
            ranked={filterCount(draft) > 0 || draft.q.trim() !== ''}
            onAnswer={onAnswer}
          />
        </div>
      ) : !draft.cityId ? (
        <EmptyState picture={<MagnifierPicture />} title="See what customers find">
          Choose a city and dates, then search. Your own rooms show too, marked “You”.
        </EmptyState>
      ) : null}
    </div>
  )
}

function NotCovered() {
  return (
    <EmptyState picture={<SignpostPicture />} title="We don't cover that city yet">
      Choose one of the cities in the list.
    </EmptyState>
  )
}

type Query = NonNullable<ReturnType<typeof toQuery>>

/**
 * `ranked`: a term or filters were given. Any of them is enough to match (PP-SEARCH-M01 OR); providers that match
 * more of them come first (OPEN_POINTS F40).
 */
function Results({
  query,
  ranked,
  onAnswer,
}: {
  query: Query
  ranked: boolean
  onAnswer: () => void
}) {
  const search = useRoomSearch(query)
  const ownId = useSessionStore((s) => s.provider?.id)
  const location = useLocation()
  const items = useMemo(() => search.data?.pages.flatMap((page) => page.items) ?? [], [search.data])
  const ratings = usePartnerRatings(
    (search.data?.pages ?? []).map((page) =>
      page.items.filter((item) => item.rating === undefined).map((item) => item.providerId),
    ),
  )
  const partial = search.data?.pages.some((page) => page.partial) ?? false
  useKeepScroll(location.key, items.length > 0)

  const answered = !search.isPending
  useEffect(() => {
    if (answered) onAnswer()
  }, [answered, location.key, onAnswer])

  // Loads the next page as the end of the list comes into view (PP-SEARCH-M02); the button does the same.
  const more = useRef<HTMLDivElement>(null)
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, isRefetchError, fetchNextPage } =
    search
  useEffect(() => {
    const target = more.current
    if (!target || !hasNextPage || isFetchingNextPage || isFetchNextPageError || isRefetchError)
      return
    if (typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void fetchNextPage()
      },
      { rootMargin: '400px' },
    )
    observer.observe(target)
    return () => observer.disconnect()
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, isRefetchError, fetchNextPage])

  if (search.isPending) return <LoadingText>Searching…</LoadingText>

  // Only when nothing loaded: a failed next page or refresh keeps the results already shown (`isError` is true then too).
  if (search.isLoadingError) {
    if (isUnavailable(search.error))
      return (
        <PageMessage
          level={2}
          picture={<ClosedSignPicture />}
          title="Back in a moment"
          action={<Button onClick={() => void search.refetch()}>Try again</Button>}
        >
          Room search can't be reached right now. Try again in a few minutes.
        </PageMessage>
      )
    if (isInvalidLocation(search.error)) return <NotCovered />
    return (
      <Alert
        tone="error"
        action={
          <Button variant="secondary" size="small" onClick={() => void search.refetch()}>
            Try again
          </Button>
        }
      >
        The search didn't work. Try again.
      </Alert>
    )
  }

  const sharedPath = `?${location.search.slice(1)}`
  const countLine = hasNextPage
    ? `${plural(items.length, 'provider')} so far`
    : plural(items.length, 'provider')

  return (
    <section aria-labelledby="results-title">
      <h2 id="results-title" className="sr-only">
        Results
      </h2>
      {isRefetchError ? (
        <div className={styles.partial}>
          <Alert
            tone="error"
            action={
              <Button variant="secondary" size="small" onClick={() => void search.refetch()}>
                Try again
              </Button>
            }
          >
            The search didn't refresh. These results may be out of date.
          </Alert>
        </div>
      ) : partial ? (
        <div className={styles.partial}>
          <Alert
            tone="warning"
            action={
              <Button variant="secondary" size="small" onClick={() => void search.refetch()}>
                Try again
              </Button>
            }
          >
            Part of the search didn't answer, so some providers may be missing. Try again in a few
            minutes.
          </Alert>
        </div>
      ) : null}
      {items.length === 0 ? (
        partial ? null : (
          <EmptyState picture={<MagnifierPicture />} title="No providers match">
            Try other words or filters, or another city.
          </EmptyState>
        )
      ) : (
        <>
          <p className={styles.count} role="status">
            {countLine}
            {ranked ? '. Best matches first.' : null}
          </p>
          <ul className={styles.list}>
            {items.map((item) => (
              <li key={`${item.providerId}-${item.city}`}>
                <SearchResultCard
                  result={
                    item.rating === undefined ? { ...item, rating: ratings[item.providerId] } : item
                  }
                  isYou={item.providerId === ownId}
                  to={`/room-search/providers/${encodeURIComponent(item.providerId)}${sharedPath}`}
                />
              </li>
            ))}
          </ul>
          <div ref={more} className={styles.more}>
            {isFetchNextPageError ? (
              <Alert
                tone="error"
                action={
                  <Button variant="secondary" size="small" onClick={() => void fetchNextPage()}>
                    Try again
                  </Button>
                }
              >
                More providers didn't load.
              </Alert>
            ) : isFetchingNextPage ? (
              <LoadingText>Loading more providers…</LoadingText>
            ) : hasNextPage ? (
              <Button variant="secondary" onClick={() => void fetchNextPage()}>
                Show more providers
              </Button>
            ) : (
              <p className={styles.end}>That's every provider for this search.</p>
            )}
          </div>
        </>
      )}
    </section>
  )
}

function isInvalidLocation(error: unknown) {
  if (!(error instanceof HttpError) || (error.status !== 400 && error.status !== 422)) return false
  const body = error.body as { errorCode?: unknown } | undefined
  return body?.errorCode === 'ERR_INVALID_LOCATION'
}

/**
 * Remembers how far down the list was scrolled for this history entry, and goes back there on Back, once the
 * cached results are on screen again.
 */
function useKeepScroll(entryKey: string, ready: boolean) {
  const navigationType = useNavigationType()
  const storageKey = `room-search-scroll:${entryKey}`

  useLayoutEffect(() => {
    // 'default' is the first page load, which every tab shares: nothing to come back to.
    if (!ready || navigationType !== 'POP' || entryKey === 'default') return
    const saved = Number(tabStorage.get(storageKey))
    if (saved > 0) window.scrollTo(0, saved)
  }, [ready, storageKey, navigationType, entryKey])

  // Before the next page scrolls to its own top, or that would be saved as this page's place.
  useLayoutEffect(() => {
    if (entryKey === 'default') return
    const save = () => tabStorage.set(storageKey, String(Math.round(window.scrollY)))
    window.addEventListener('scroll', save, { passive: true })
    return () => window.removeEventListener('scroll', save)
  }, [storageKey, entryKey])
}

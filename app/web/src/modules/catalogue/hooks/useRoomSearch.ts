import { useInfiniteQuery, useQueries, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import {
  catalogueService,
  type City,
  type CountryCode,
  type ProviderRatings,
  type RoomSearchQuery,
  type Stay,
} from '../services/catalogueService'
import { loadFailed } from '@/shared/http/loadError'
import { countries } from '@/shared/config/countries'
import { isoDay } from '../ui/searchRules'
import { citiesQuery } from './useBranches'

export const searchKeys = {
  results: (query: RoomSearchQuery) => ['room-search', 'results', query] as const,
  provider: (providerId: string, stay: Stay, cityId: string) =>
    ['room-search', 'provider', providerId, cityId, stay] as const,
  ratings: (providerIds: string[]) => ['room-search', 'ratings', providerIds] as const,
  comments: (providerId: string) => ['room-search', 'comments', providerId] as const,
}

export interface CityGroup {
  countryCode: CountryCode
  countryName: string
  cities: City[]
}

/** The search markets: the cities of both countries, shared with the branch dialog's cache. */
export function useSearchCities() {
  const results = useQueries({
    queries: countries.map(({ code }) => citiesQuery(code)),
  })
  const groups: CityGroup[] = countries.map(({ code, name }, i) => ({
    countryCode: code,
    countryName: name,
    cities: results[i].data ?? [],
  }))
  return {
    groups,
    isPending: results.some((r) => r.isPending),
    failed: results.some(loadFailed),
    isFetching: results.some((r) => r.isFetching),
    refetch: () => results.forEach((r) => void r.refetch()),
  }
}

/**
 * W-12's results, one page at a time (PP-SEARCH-M02). The pages stay cached, so coming Back from a provider
 * shows the same list at once.
 */
export function useRoomSearch(query: RoomSearchQuery | null) {
  return useInfiniteQuery({
    queryKey: query ? searchKeys.results(query) : ['room-search', 'none'],
    queryFn: ({ pageParam }) => catalogueService.searchRooms(query!, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled: query !== null,
    // Availability changes as people book; a minute is close enough for a look at the market.
    staleTime: 60_000,
  })
}

// The service already asks the Customer Portal four times before it gives up, so a failure isn't retried here.
const ratingsQuery = (providerIds: string[]) => ({
  queryKey: searchKeys.ratings(providerIds),
  queryFn: () => catalogueService.ratings(providerIds),
  staleTime: 60_000,
  retry: false,
})

/**
 * The ratings of the providers on each page of results, asked for page by page, so the results never wait for them.
 * Answers with a provider's ratings, 'loading', or null when they couldn't be read.
 */
export function useResultRatings(pages: string[][]) {
  const asked = pages.filter((ids) => ids.length > 0)
  const results = useQueries({ queries: asked.map(ratingsQuery) })
  return (providerId: string): ProviderRatings | 'loading' | null => {
    const page = results[asked.findIndex((ids) => ids.includes(providerId))]
    return page?.data?.[providerId] ?? (page?.isPending ? 'loading' : null)
  }
}

/** W-13: one provider's ratings. */
export function useProviderRatings(providerId: string) {
  return useQuery({
    ...ratingsQuery([providerId]),
    select: (ratings) => ratings[providerId],
  })
}

/** W-13: what guests wrote about the signed-in provider, one page of reviews at a time (PP-RATING-S01). */
export function useOwnComments(providerId: string) {
  return useInfiniteQuery({
    queryKey: searchKeys.comments(providerId),
    queryFn: ({ pageParam }) => catalogueService.comments(providerId, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    staleTime: 60_000,
    retry: false,
  })
}

/** W-13: one provider's rooms in the searched city for the stay. */
export function useProviderRooms(providerId: string, stay: Stay | null, cityId: string) {
  return useQuery({
    queryKey: stay
      ? searchKeys.provider(providerId, stay, cityId)
      : ['room-search', 'provider', 'none'],
    queryFn: () => catalogueService.providerRooms(providerId, stay!, cityId),
    enabled: stay !== null && cityId !== '',
    staleTime: 60_000,
  })
}

/** Today's date (yyyy-mm-dd), read once when the screen opens, for the date checks. */
export function useToday() {
  const [today] = useState(() => isoDay(new Date()))
  return today
}

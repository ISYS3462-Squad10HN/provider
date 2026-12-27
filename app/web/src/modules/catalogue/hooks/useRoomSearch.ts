import { useInfiniteQuery, useQueries, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import {
  catalogueService,
  type City,
  type CountryCode,
  type RoomSearchQuery,
  type Stay,
} from '../services/catalogueService'
import { countries } from '../ui/options'
import { isoDay } from '../ui/searchRules'
import { branchKeys } from './useBranches'

export const searchKeys = {
  results: (query: RoomSearchQuery) => ['room-search', 'results', query] as const,
  provider: (providerId: string, stay: Stay, cityId: string) =>
    ['room-search', 'provider', providerId, cityId, stay] as const,
}

export interface CityGroup {
  countryCode: CountryCode
  countryName: string
  cities: City[]
}

/** The search markets: the cities of both countries, shared with the branch dialog's cache. */
export function useSearchCities() {
  const results = useQueries({
    queries: countries.map(({ code }) => ({
      queryKey: branchKeys.cities(code),
      queryFn: () => catalogueService.cities(code),
      staleTime: 24 * 60 * 60_000,
    })),
  })
  const groups: CityGroup[] = countries.map(({ code, name }, i) => ({
    countryCode: code,
    countryName: name,
    cities: results[i].data ?? [],
  }))
  return {
    groups,
    isPending: results.some((r) => r.isPending),
    isError: results.some((r) => r.isError),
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

/** W-13: one provider's rooms in the searched city for the stay, with its ratings. */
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

export function usePartnerRatings(batches: string[][]) {
  const results = useQueries({
    queries: batches.filter(ids => ids.length > 0).map(ids => ({
      queryKey: ['room-search', 'ratings', ids],
      queryFn: () => catalogueService.ratings(ids),
      staleTime: 60_000,
      retry: false,
    })),
  })
  return Object.assign({}, ...results.map(result => result.data ?? {})) as
    Record<string, import('../services/catalogueService').ProviderRatings | null | undefined>
}

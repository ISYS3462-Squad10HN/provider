import { useQuery } from '@tanstack/react-query'
import { subscriptionService, type PartnerNetwork } from '../services/subscriptionService'

// Days before the end of the paid year when the renewal reminder starts to show.
const REMIND_DAYS = 30

const partnerNetworkQuery = {
  queryKey: ['subscription', 'partner-network'],
  queryFn: subscriptionService.partnerNetwork,
  staleTime: 5 * 60_000,
}

export function usePartnerNetwork() {
  return useQuery(partnerNetworkQuery)
}

function daysLeft(data: PartnerNetwork) {
  if (!data.endsAt) return null
  const days = Math.ceil((Date.parse(data.endsAt) - Date.now()) / 86_400_000)
  return days >= 0 && days <= REMIND_DAYS ? days : null
}

/** Days left when the subscription ends within the reminder window; otherwise null. */
export function useRenewalDaysLeft() {
  return useQuery({ ...partnerNetworkQuery, select: daysLeft }).data ?? null
}

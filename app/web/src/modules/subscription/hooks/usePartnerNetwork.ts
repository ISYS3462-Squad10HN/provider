import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { HttpError } from '@/shared/http/httpClient'
import { isFinalAnswer } from '@/shared/http/temporary'
import { daysBetween } from '@/shared/day'
import { useMarketToday, useRefetchOnNewDay } from '@/shared/useMarketToday'
import { subscriptionService, type PartnerNetwork } from '../services/subscriptionService'

// Days before the end of the paid year when the renewal reminder starts to show.
const REMIND_DAYS = 30

// Every key starts with 'subscription', so one invalidation refreshes status, payments and the reminder.
export const subscriptionKeys = {
  all: ['subscription'] as const,
  partnerNetwork: ['subscription', 'partner-network'] as const,
  payments: ['subscription', 'payments'] as const,
  checkout: (sessionId: string) => ['subscription', 'checkout', sessionId] as const,
}

const partnerNetworkQuery = {
  queryKey: subscriptionKeys.partnerNetwork,
  queryFn: subscriptionService.partnerNetwork,
  staleTime: 5 * 60_000,
}

/**
 * The subscription as it is on `today`. Access ends when the day after the last paid one starts, so a page left open
 * says so at midnight, also when the service can't be reached just then.
 */
function onDay(data: PartnerNetwork, today: string): PartnerNetwork {
  if (!data.active || !data.endsAt || data.endsAt >= today) return data
  const status = data.status === 'ACTIVE' ? 'EXPIRED' : data.status
  return { ...data, active: false, status, renewFrom: null }
}

/** The subscription as it is today; asked for again at midnight, as it may have been renewed elsewhere. */
export function usePartnerNetwork() {
  const today = useRefetchOnNewDay(subscriptionKeys.partnerNetwork)
  return useQuery({
    ...partnerNetworkQuery,
    select: (data: PartnerNetwork) => onDay(data, today),
  })
}

/** Days after today until the last paid day, which counts in full (0 on that day); null when not active. */
export function daysLeft(data: PartnerNetwork, today: string) {
  if (!data.active || !data.endsAt) return null
  return Math.max(0, daysBetween(today, data.endsAt))
}

/** True from 30 days before the end: renewing is open and the reminder shows. */
export function inRenewalWindow(data: PartnerNetwork, today: string) {
  const days = daysLeft(data, today)
  return days !== null && days <= REMIND_DAYS
}

/** Days left when the subscription ends within the reminder window; otherwise null. */
export function useRenewalDaysLeft() {
  const today = useMarketToday()
  const { data } = usePartnerNetwork()
  return data && inRenewalWindow(data, today) ? daysLeft(data, today) : null
}

/** Rows for W-10's payments table (one a year, so one page); the table loads it, this hook says how. */
export function usePaymentList() {
  return {
    queryKey: subscriptionKeys.payments,
    loadPage: async () => ({ items: await subscriptionService.payments(), nextCursor: null }),
  }
}

const isRefused = (error: unknown): error is HttpError =>
  error instanceof HttpError && error.status === 409

/**
 * Starts checkout and sends the browser to the payment page. Throws a plain message for the screen.
 * A refusal (409) means this page is out of date, for example after paying in another tab. So the subscription is
 * loaded again first; the page leaves the app on success, so then there is nothing to update.
 */
export function useStartCheckout() {
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationFn: subscriptionService.startCheckout,
    onError: (error) =>
      isRefused(error)
        ? queryClient.invalidateQueries({ queryKey: subscriptionKeys.all })
        : undefined,
  })
  return {
    start: async () => {
      try {
        const { checkoutUrl } = await mutation.mutateAsync()
        window.location.assign(checkoutUrl)
      } catch (e) {
        // Too early to renew, already paid, or still being confirmed: the service says which.
        if (isRefused(e))
          throw new Error(
            e.message === 'Request failed with status 409'
              ? 'You can’t pay right now. Reload the page to see your subscription.'
              : e.message,
          )
        throw new Error('Couldn’t open the payment page. Nothing was charged; try again.')
      }
    },
    // Stays true while the browser leaves for the payment page.
    starting: mutation.isPending || mutation.isSuccess,
  }
}

const CHECK_EVERY = 2_000
/** How long to keep asking before saying it is taking longer than usual. */
export const CHECK_FOR = 120_000

/**
 * W-11: the result of one checkout. While the payment provider hasn't confirmed yet (PENDING), asks again
 * every 2 seconds; once settled, refreshes the status, payments and reminder. A failed check that may pass on
 * its own (network, 5xx, 408/425/429 such as the gateway rate-limiting) is not an answer: it keeps
 * "confirming" and asks again. Only the service's definite answer (another 4xx) means the checkout isn't known
 * (`notFound`). After 2 minutes it stops asking (`gaveUp`) until `checkAgain` (PR #94 lesson: never repeat a
 * request on its own without end).
 */
export function useCheckoutResult(sessionId: string | null) {
  const queryClient = useQueryClient()
  const [gaveUp, setGaveUp] = useState(false)
  const query = useQuery({
    queryKey: subscriptionKeys.checkout(sessionId ?? ''),
    queryFn: async () => {
      const result = await subscriptionService.checkoutResult(sessionId!)
      if (result.status !== 'PENDING')
        void queryClient.invalidateQueries({ queryKey: subscriptionKeys.partnerNetwork })
      if (result.status === 'PAID')
        void queryClient.invalidateQueries({ queryKey: subscriptionKeys.payments })
      return result
    },
    enabled: Boolean(sessionId),
    refetchInterval: (q) => {
      const settled = q.state.data && q.state.data.status !== 'PENDING'
      const unknown = isFinalAnswer(q.state.error)
      return settled || unknown || gaveUp ? false : CHECK_EVERY
    },
    staleTime: 0,
  })

  const settled = !!query.data && query.data.status !== 'PENDING'
  const notFound = isFinalAnswer(query.error)
  const waiting = Boolean(sessionId) && !settled && !notFound
  useEffect(() => {
    if (!waiting || gaveUp) return
    const timer = setTimeout(() => setGaveUp(true), CHECK_FOR)
    return () => clearTimeout(timer)
  }, [waiting, gaveUp])

  return {
    data: settled ? query.data : undefined,
    notFound,
    gaveUp: waiting && gaveUp,
    checking: query.isFetching,
    checkAgain: () => {
      setGaveUp(false)
      void query.refetch()
    },
  }
}

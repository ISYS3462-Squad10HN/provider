import { urls } from '@/shared/config/urls'
import { httpClient } from '@/shared/http/httpClient'

export interface PartnerNetwork {
  active: boolean
  /** End of the paid year; null when there is no subscription. */
  endsAt: string | null
}

// The only part of the subscription module that talks to the backend.
export const subscriptionService = {
  partnerNetwork: () => httpClient.get<PartnerNetwork>(urls.subscription.partnerNetwork),
}

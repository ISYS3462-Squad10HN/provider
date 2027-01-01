import { urls } from '@/shared/config/urls'
import { httpClient } from '@/shared/http/httpClient'

/**
 * The provider's yearly Partner network subscription (the shared PMS, SRS 2.9; ERD PMS_SUBSCRIPTION).
 * NONE: never subscribed. ACTIVE: paid year running. EXPIRED: the last year ended.
 * PROCESSING: back from the payment page, waiting for the payment provider to confirm.
 */
export type PartnerNetworkStatus = 'NONE' | 'ACTIVE' | 'EXPIRED' | 'PROCESSING'

export interface PartnerNetwork {
  status: PartnerNetworkStatus
  /** True while the paid year runs: partner sites show the rooms. */
  active: boolean
  /** First paid day; null when never subscribed. This date and the ones below have no time: `2027-01-14`. */
  startedAt: string | null
  /** The last paid day (ERD valid_until), which counts in full; null when never subscribed. */
  endsAt: string | null
  /** The yearly fee in major units, e.g. 200 USD (ERD annual_fee_minor 20000, exponent 2). */
  annualFee: number
  currency: string
  /** When renewing opens (30 days before the end); null when not active. */
  renewFrom: string | null
}

export type PaymentStatus = 'PAID' | 'PENDING' | 'FAILED' | 'REFUNDED'

/** One payment for one year (ERD PMS_SUBSCRIPTION_PAYMENT). */
export interface PartnerPayment {
  id: string
  paidAt: string
  periodStart: string
  periodEnd: string
  amount: number
  currency: string
  status: PaymentStatus
  /** The payment provider's receipt page, when the backend keeps it. */
  receiptUrl: string | null
}

/** Where to send the browser to pay; the payment provider sends it back to /subscription/return. */
export interface CheckoutStart {
  checkoutUrl: string
}

export type CheckoutStatus = 'PAID' | 'PENDING' | 'CANCELLED' | 'FAILED'

/** The result of one checkout, read on the return page (W-11). */
export interface CheckoutResult {
  status: CheckoutStatus
  amount: number
  currency: string
  /** The last paid day once paid. */
  validUntil: string | null
}

// The only part of the subscription module that talks to the backend.
export const subscriptionService = {
  partnerNetwork: () => httpClient.get<PartnerNetwork>(urls.subscription.partnerNetwork),

  payments: () => httpClient.get<PartnerPayment[]>(urls.subscription.payments),

  /** Starts a payment for a new year: the first one, a renewal or after it ended. */
  startCheckout: () => httpClient.post<CheckoutStart>(urls.subscription.checkout),

  checkoutResult: (sessionId: string) =>
    httpClient.get<CheckoutResult>(urls.subscription.checkoutResult(sessionId)),
}

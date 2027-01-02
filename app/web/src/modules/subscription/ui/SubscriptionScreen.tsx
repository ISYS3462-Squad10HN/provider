import { useEffect, useRef, useState } from 'react'
import { PagedTable, type Column } from '@/headless/PagedTable'
import { formatDate } from '@/shared/format'
import { loadFailed } from '@/shared/http/loadError'
import {
  Alert,
  Button,
  CheckIcon,
  ExternalIcon,
  LoadError,
  LoadingText,
  PageHeader,
  PageLink,
} from '@/shared/ui'
import { useMarketToday } from '@/shared/useMarketToday'
import {
  daysLeft,
  inRenewalWindow,
  usePartnerNetwork,
  usePaymentList,
  useStartCheckout,
} from '../hooks/usePartnerNetwork'
import type { PartnerNetwork, PartnerPayment } from '../services/subscriptionService'
import { endsIn, formatFee, formatPeriod, nextPeriodStart, periodEnd, yearUsed } from './format'
import { PaymentStatusWord, PlanStatus, YearBar } from './parts'
import styles from './SubscriptionScreen.module.css'

const GIVES = [
  'Travellers on partner booking sites can find and book your rooms.',
  'Their bookings arrive in Bookings like any other.',
  'Their ratings are included in your Ratings.',
]

/** W-10: the yearly Partner network subscription (PP-PMS-S01, S02). The UI never says "PMS". */
export function SubscriptionScreen() {
  const network = usePartnerNetwork()
  const payments = usePaymentList()

  const columns: Column<PartnerPayment>[] = [
    { id: 'paid', header: 'Paid on', cell: (p) => formatDate(p.paidAt) },
    {
      id: 'covers',
      header: 'Covers',
      hideOnPhone: true,
      cell: (p) => (
        <span className={styles.nowrap}>{formatPeriod(p.periodStart, p.periodEnd)}</span>
      ),
    },
    { id: 'status', header: 'Status', cell: (p) => <PaymentStatusWord status={p.status} /> },
    {
      id: 'amount',
      header: 'Amount',
      numeric: true,
      cell: (p) => formatFee(p.amount, p.currency),
    },
    {
      id: 'receipt',
      header: 'Receipt',
      hideHeader: true,
      cell: (p) =>
        p.receiptUrl ? (
          <a
            href={p.receiptUrl}
            target="_blank"
            rel="noreferrer"
            className={`${styles.receipt} tap-area`}
          >
            Receipt
            <ExternalIcon />
            <span className="sr-only"> for {formatDate(p.paidAt)} (opens in a new tab)</span>
          </a>
        ) : null,
    },
  ]

  return (
    <div>
      <PageHeader
        title="Partner network"
        description="Show your rooms on our partner booking sites too, so more travellers can find and book them."
      />

      <div className={styles.layout}>
        <section className={styles.plan} aria-labelledby="plan-title">
          <h2 id="plan-title" className="sr-only">
            Your subscription
          </h2>
          {!network.data && loadFailed(network) ? (
            <LoadError query={network}>Couldn’t load your subscription.</LoadError>
          ) : !network.data ? (
            <LoadingText>Loading your subscription…</LoadingText>
          ) : (
            <PlanCard
              data={network.data}
              outdated={network.isError}
              checking={network.isFetching}
              onCheckAgain={() => void network.refetch()}
            />
          )}
        </section>

        <div className={styles.about}>
          <section aria-labelledby="gives">
            <h2 id="gives">What you get</h2>
            <ul className={styles.gives}>
              {GIVES.map((line) => (
                <li key={line}>
                  <CheckIcon />
                  {line}
                </li>
              ))}
            </ul>
            <p className={styles.muted}>You choose which rooms are shared, room by room.</p>
            <PageLink to="/branches">Branches and rooms</PageLink>
          </section>
          <section aria-labelledby="if-ends">
            <h2 id="if-ends">If it ends</h2>
            <p>
              Partner sites stop showing your rooms and take no new bookings for them. Bookings
              already made go ahead as normal.
            </p>
          </section>
        </div>
      </div>

      {/* Never subscribed: no payments to list, so no empty table either. */}
      {network.data && network.data.status !== 'NONE' ? (
        <section className={styles.payments} aria-labelledby="payments">
          <h2 id="payments">Payments</h2>
          <PagedTable
            label="Payments"
            queryKey={payments.queryKey}
            loadPage={payments.loadPage}
            columns={columns}
            getRowKey={(p) => p.id}
            empty="No payments yet."
          />
        </section>
      ) : null}
    </div>
  )
}

interface PlanCardProps {
  data: PartnerNetwork
  /** The last refresh failed, so this is what was known before it. */
  outdated: boolean
  checking: boolean
  onCheckAgain: () => void
}

/** The status, the paid year and the one action that fits it (subscribe, renew, subscribe again). */
function PlanCard({ data, outdated, checking, onCheckAgain }: PlanCardProps) {
  const today = useMarketToday()
  const checkout = useStartCheckout()
  const [failed, setFailed] = useState<{ message: string; data: PartnerNetwork } | null>(null)
  // Only for the subscription it was about: once that has changed, the card itself says what is going on.
  const error = failed?.data === data ? failed.message : null
  const card = useRef<HTMLDivElement>(null)
  const pressed = useRef(false)

  const pay = async () => {
    pressed.current = true
    setFailed(null)
    try {
      await checkout.start()
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Couldn’t open the payment page.'
      setFailed({ message, data })
    }
  }
  const checkAgain = () => {
    pressed.current = true
    onCheckAgain()
  }

  // The button that was pressed can be gone with the new data or the notice: keep the keyboard focus on the card.
  useEffect(() => {
    if (pressed.current && document.activeElement === document.body) card.current?.focus()
    pressed.current = false
  }, [data, outdated])

  const notice = outdated ? (
    <LoadError tone="warning" query={{ isFetching: checking, refetch: checkAgain }}>
      Couldn’t refresh your subscription, so this may be out of date.
    </LoadError>
  ) : null

  const fee = formatFee(data.annualFee, data.currency)
  const days = daysLeft(data, today)
  const renewOpen = inRenewalWindow(data, today)
  const payNote = 'You’ll pay by card on Stripe’s secure page and come back here.'

  if (data.status === 'PROCESSING') {
    return (
      <div ref={card} tabIndex={-1} className={styles.card}>
        <PlanStatus kind="clock">Confirming your payment</PlanStatus>
        <p className={styles.muted}>
          Stripe is confirming your payment. This usually takes less than a minute; you don’t need
          to pay again.
        </p>
        <Button variant="secondary" size="small" className={styles.start} onClick={checkAgain}>
          Check again
        </Button>
        {notice}
      </div>
    )
  }

  if (data.active && data.endsAt && days !== null) {
    const nextStart = nextPeriodStart(data.endsAt)
    const year = yearUsed(data.endsAt, data.startedAt, today)
    return (
      <div ref={card} tabIndex={-1} className={styles.card}>
        <PlanStatus kind={renewOpen ? 'waiting' : 'done'}>
          {renewOpen ? `Active, ${endsIn(days)}` : 'Active'}
        </PlanStatus>
        <dl className={styles.facts}>
          <dt>Paid until</dt>
          <dd>{formatDate(data.endsAt)}</dd>
          {data.startedAt ? (
            <>
              <dt>Subscribed since</dt>
              <dd>{formatDate(data.startedAt)}</dd>
            </>
          ) : null}
        </dl>
        <YearBar used={year.used} total={year.total} ending={renewOpen} />
        <p className={styles.daysLeft}>
          {year.aheadPaid
            ? `${year.used} of ${year.total} days of this year used; next year is already paid (${days} days left in all)`
            : `${year.used} of ${year.total} days used, ${days} ${days === 1 ? 'day' : 'days'} left`}
        </p>
        {renewOpen ? (
          <>
            <p className={styles.renewal}>
              Next year: <b>{fee}</b> for {formatPeriod(nextStart, periodEnd(nextStart))}
            </p>
            {error ? <Alert tone="error">{error}</Alert> : null}
            <Button variant="accent" className={styles.wide} busy={checkout.starting} onClick={pay}>
              Renew for a year
            </Button>
            <p className={styles.note}>
              The new year starts when this one ends, so renewing early loses no days. {payNote}
            </p>
          </>
        ) : data.renewFrom ? (
          <p className={styles.note}>You can renew from {formatDate(data.renewFrom)}.</p>
        ) : null}
        {notice}
      </div>
    )
  }

  const ended = data.status === 'EXPIRED' && data.endsAt
  return (
    <div ref={card} tabIndex={-1} className={styles.card}>
      <PlanStatus kind={ended ? 'ended' : 'none'}>
        {ended ? (
          <>
            Ended <span className={styles.when}>{formatDate(data.endsAt!)}</span>
          </>
        ) : (
          'Not subscribed'
        )}
      </PlanStatus>
      <p className={styles.price}>
        <b>{fee}</b> <span>a year</span>
      </p>
      {error ? <Alert tone="error">{error}</Alert> : null}
      <Button variant="accent" className={styles.wide} busy={checkout.starting} onClick={pay}>
        {ended ? 'Subscribe again' : 'Subscribe for a year'}
      </Button>
      <p className={styles.note}>{payNote}</p>
      {notice}
    </div>
  )
}

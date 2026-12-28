import type { ReactNode } from 'react'
import { StatusMark, type StatusKind } from '@/shared/ui'
import type { PaymentStatus } from '../services/subscriptionService'
import styles from './parts.module.css'

/** The subscription's state at the top of the plan card: 24px mark + words. Gold clock while it ends soon. */
export function PlanStatus({ kind, children }: { kind: StatusKind; children: ReactNode }) {
  return (
    <p className={styles.plan}>
      <StatusMark kind={kind} size={24} />
      {children}
    </p>
  )
}

const PAYMENT: Record<PaymentStatus, { kind: StatusKind; label: string }> = {
  PAID: { kind: 'done', label: 'Paid' },
  PENDING: { kind: 'clock', label: 'Being confirmed' },
  FAILED: { kind: 'problem', label: 'Failed' },
  REFUNDED: { kind: 'ended', label: 'Refunded' },
}

/** A payment's state in the payments table. */
export function PaymentStatusWord({ status }: { status: PaymentStatus }) {
  const { kind, label } = PAYMENT[status]
  return (
    <span className={styles.word}>
      <StatusMark kind={kind} />
      {label}
    </span>
  )
}

/**
 * The paid year used so far, with today marked (round 24 C): indigo fill; gold in the last 30 days, like the
 * renewal notice. The words beside it carry the numbers ("353 of 365 days used, 13 days left").
 */
export function YearBar({ used, total, ending }: { used: number; total: number; ending: boolean }) {
  const share = `${(used / total) * 100}%`
  return (
    <div
      className={[styles.year, ending && styles.yearEnding].filter(Boolean).join(' ')}
      aria-hidden="true"
    >
      <span style={{ width: share }} />
      <i style={{ left: share }} />
    </div>
  )
}

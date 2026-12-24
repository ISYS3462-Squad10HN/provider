import type { ConfirmOptions } from '@/headless/ConfirmDialog'
import { HttpError } from '@/shared/http/httpClient'
import { countryName } from '@/shared/config/countries'
import { formatDate, formatMoney, plural } from '@/shared/format'
import {
  Alert,
  Button,
  PencilIcon,
  RoomThumb,
  SidePanel,
  SidePanelActions,
  SidePanelLoading,
} from '@/shared/ui'
import { useEndPackage, usePackage } from '../hooks/useDiscountPackages'
import type { DiscountPackage } from '../services/discountService'
import { PackageForm } from './PackageForm'
import styles from './PackagePanel.module.css'
import { DiscountTile, StatusWord } from './parts'
import { discounted } from './rules'

interface PackagePanelProps {
  /** A package id, or null to add a new one. */
  packageId: string | null
  editing: boolean
  onEdit: () => void
  onStopEditing: () => void
  onSaved: (saved: DiscountPackage) => void
  onClose: () => void
  onDirtyChange: (dirty: boolean, isAdded?: boolean) => void
  askConfirm: (options: ConfirmOptions) => void
}

/**
 * W-07 panel. Opens read-only so a click can't change a live discount; "Edit package" turns it into the
 * form (lo-fi review, 9 Dec). A new package opens straight in the form.
 */
export function PackagePanel({
  packageId,
  editing,
  onEdit,
  onStopEditing,
  onSaved,
  onClose,
  onDirtyChange,
  askConfirm,
}: PackagePanelProps) {
  const query = usePackage(packageId)
  const pkg = query.data

  if (!packageId) {
    return (
      <SidePanel title="New package" onClose={onClose}>
        <PackageForm onCancel={onClose} onSaved={onSaved} onDirtyChange={onDirtyChange} />
      </SidePanel>
    )
  }

  return (
    <SidePanel title={pkg?.name ?? 'Discount package'} onClose={onClose}>
      {query.error instanceof HttpError && query.error.status === 404 ? (
        // A wrong or old link (packages are never deleted, only ended): say so, no retry (DESIGN.md §9).
        <p className={styles.muted}>
          We couldn’t find this package; the link may be wrong. Choose one from the list.
        </p>
      ) : query.isError ? (
        <Alert
          tone="error"
          action={
            <Button variant="secondary" size="small" onClick={() => void query.refetch()}>
              Try again
            </Button>
          }
        >
          Couldn’t load this package.
        </Alert>
      ) : null}
      {query.isPending ? <SidePanelLoading>Loading package…</SidePanelLoading> : null}

      {pkg && editing ? (
        <PackageForm
          pkg={pkg}
          onCancel={onStopEditing}
          onSaved={onSaved}
          onDirtyChange={onDirtyChange}
        />
      ) : null}
      {pkg && !editing ? (
        <PackageDetails pkg={pkg} onEdit={onEdit} askConfirm={askConfirm} />
      ) : null}
    </SidePanel>
  )
}

const names = new Intl.ListFormat('en-GB', { type: 'conjunction' })
const SHOW_ROOMS = 4

/** D-06 names the rooms that lose the discount, so the receptionist knows what changes. */
function endMessage(rooms: DiscountPackage['rooms']) {
  if (rooms.length === 0) return 'No rooms use it now.'
  const shown = rooms.slice(0, SHOW_ROOMS).map((r) => `${r.name} (${r.branchName})`)
  const rest = rooms.length - shown.length
  const list = names.format(rest ? [...shown, plural(rest, 'other room')] : shown)
  return rooms.length === 1
    ? `${list} goes back to its normal price for new bookings.`
    : `${list} go back to their normal price for new bookings.`
}

function PackageDetails({
  pkg,
  onEdit,
  askConfirm,
}: {
  pkg: DiscountPackage
  onEdit: () => void
  askConfirm: (options: ConfirmOptions) => void
}) {
  const endPackage = useEndPackage()
  const active = pkg.status === 'ACTIVE'
  const roomCount = pkg.rooms.length

  return (
    <>
      <div className={styles.summary}>
        <DiscountTile percentage={pkg.percentage} status={pkg.status} large />
        <p>
          {pkg.percentage}% off the nightly price for Premium customers
          {active ? ' on the rooms below.' : '.'}
        </p>
      </div>

      <dl className={styles.list}>
        <dt>Status</dt>
        <dd>
          <StatusWord status={pkg.status} />
        </dd>
        <dt>Country</dt>
        <dd>{countryName(pkg.countryCode)}</dd>
        <dt>Started</dt>
        <dd>{formatDate(pkg.startedAt)}</dd>
        <dt>{active ? 'Runs' : 'Ended'}</dt>
        <dd>
          {active
            ? pkg.endsOn
              ? `Until ${formatDate(pkg.endsOn)}, or until you end it`
              : 'Until you end it'
            : pkg.endedAt
              ? formatDate(pkg.endedAt)
              : 'Date not known'}
        </dd>
      </dl>

      {active ? (
        <section className={styles.section} aria-labelledby="package-rooms">
          <h3 id="package-rooms">Rooms using it ({roomCount})</h3>
          {roomCount ? (
            <ul className={styles.rooms}>
              {pkg.rooms.map((room) => (
                <li key={room.id}>
                  <RoomThumb url={room.coverPhotoUrl} />
                  <span className={styles.roomName}>
                    {room.name}
                    <span className={styles.branch}>{room.branchName}</span>
                  </span>
                  <span className={styles.price}>
                    <span className="sr-only">Normal price </span>
                    <s>{formatMoney(room.nightlyPrice, room.currency)}</s>
                    <span className="sr-only">, Premium price </span>
                    <span className={styles.premiumPrice}>
                      {formatMoney(discounted(room.nightlyPrice, pkg.percentage), room.currency)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.muted}>
              No rooms use it yet, so no one gets this discount. Edit the package to choose rooms.
            </p>
          )}
        </section>
      ) : (
        <p className={styles.muted}>
          Its rooms went back to their normal price. Bookings made before it ended kept the
          discount.
        </p>
      )}

      {active ? (
        <>
          <p className={styles.note}>
            Bookings keep the price they were made at. Changing or ending this package affects new
            bookings only.
          </p>
          <SidePanelActions>
            {/* Same quiet link-style button as "Edit branch" on W-04 (round 15 B). */}
            <Button variant="quiet" onClick={onEdit}>
              <PencilIcon />
              Edit package
            </Button>
            <Button
              variant="danger"
              onClick={() =>
                askConfirm({
                  title: `End “${pkg.name}”?`,
                  message: `${endMessage(pkg.rooms)} Bookings already made keep their discounted price. This can’t be undone.`,
                  confirmLabel: 'End package',
                  cancelLabel: 'Keep package',
                  danger: true,
                  onConfirm: () => endPackage(pkg),
                })
              }
            >
              End package
            </Button>
          </SidePanelActions>
        </>
      ) : null}
    </>
  )
}

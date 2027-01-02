import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import type { ConfirmOptions } from '@/headless/ConfirmDialog'
import { MultiSelect } from '@/headless/MultiSelect'
import { countries, countryName, type CountryCode } from '@/shared/config/countries'
import { formatDate, formatMoney } from '@/shared/format'
import { loadFailed } from '@/shared/http/loadError'
import {
  Alert,
  Button,
  LoadError,
  SelectField,
  SidePanelActions,
  TextField,
  LoadingText,
  useFocusFirstError,
} from '@/shared/ui'
import { UnavailableRooms, useRoomChoices, useSavePackage } from '../hooks/useDiscountPackages'
import type { DiscountPackage, RoomTransfer } from '../services/discountService'
import styles from './PackagePanel.module.css'
import {
  discounted,
  PACKAGE_NAME_MAX,
  parsePercentage,
  refusedPackageFields,
  validatePackage,
  type PackageFieldErrors,
} from './rules'

interface PackageFormProps {
  /** The package to edit; leave out to add a new one. */
  pkg?: DiscountPackage
  onCancel: () => void
  onSaved: (saved: DiscountPackage) => void
  askConfirm: (options: ConfirmOptions) => void
  /**
   * Tells the screen when typing would be lost, so closing the panel can ask first; `isAdded` when a new package is
   * on the server already and only its rooms aren't.
   */
  onDirtyChange: (dirty: boolean, isAdded?: boolean) => void
}

/** W-07 form, inside the panel: name, country, discount, and the rooms that use it. */
export function PackageForm({
  pkg,
  onCancel,
  onSaved,
  onDirtyChange,
  askConfirm,
}: PackageFormProps) {
  const { save, saving, isAdded } = useSavePackage(pkg?.id)
  const choices = useRoomChoices()
  const startRooms = useMemo(() => pkg?.rooms.map((r) => r.id) ?? [], [pkg])
  const [name, setName] = useState(pkg?.name ?? '')
  const [chosenCountry, setCountry] = useState<CountryCode | null>(pkg?.countryCode ?? null)
  const [percentage, setPercentage] = useState(pkg ? String(pkg.percentage) : '')
  const [roomIds, setRoomIds] = useState<string[]>(startRooms)
  // Checked live once Save has been tried, so a fixed field loses its error straight away.
  const [tried, setTried] = useState(false)
  const [unavailable, setUnavailable] = useState<{ id: string; name: string }[]>([])
  const [saveError, setSaveError] = useState<string | null>(null)
  const formRef = useRef<HTMLFormElement>(null)

  const allRooms = choices.data ?? []
  // Starts in the country the provider has rooms in.
  const country =
    chosenCountry ??
    countries.find((c) => allRooms.some((r) => r.countryCode === c.code))?.code ??
    'JP'

  const dirty =
    name !== (pkg?.name ?? '') ||
    percentage !== (pkg ? String(pkg.percentage) : '') ||
    (!pkg && chosenCountry !== null) ||
    roomIds.length !== startRooms.length ||
    roomIds.some((id) => !startRooms.includes(id))

  useEffect(() => onDirtyChange(dirty, isAdded), [dirty, isAdded, onDirtyChange])
  useEffect(() => () => onDirtyChange(false), [onDirtyChange])

  // What the service refused, until something in the form is changed.
  const [refused, setRefused] = useState<{ errors: PackageFieldErrors; at: string } | null>(null)
  const typed = JSON.stringify([name, country, percentage])
  const errors: PackageFieldErrors = {
    ...(refused?.at === typed ? refused.errors : {}),
    ...(tried ? validatePackage(name, percentage, pkg?.percentage) : {}),
  }
  const focusFirstError = useFocusFirstError(formRef)
  const rooms = allRooms.filter((r) => r.countryCode === country)
  const transfers = rooms.flatMap((room): RoomTransfer[] =>
    roomIds.includes(room.id) && room.packageId && room.packageId !== pkg?.id
      ? [{ ...room, packageId: room.packageId, packageName: room.packageName ?? 'another package' }]
      : [],
  )
  const options = rooms.map((r) => ({
    value: r.id,
    label:
      r.packageId && r.packageId !== pkg?.id
        ? `${r.name}, ${r.branchName} (now in ${r.packageName})`
        : `${r.name}, ${r.branchName}`,
  }))

  // One worked example from the first chosen room, so the percentage reads as money.
  const pct =
    pkg && percentage === String(pkg.percentage) ? pkg.percentage : parsePercentage(percentage)
  const sample = rooms.find((r) => roomIds.includes(r.id))
  const example =
    sample && pct > 0 && pct <= 100
      ? `${sample.name}: ${formatMoney(sample.nightlyPrice, sample.currency)} → ${formatMoney(
          discounted(sample.nightlyPrice, pct),
          sample.currency,
        )} a night for Premium customers${
          pkg?.status === 'SCHEDULED' ? ` from ${formatDate(pkg.startedAt)}` : ''
        }.`
      : 'Off the nightly price, for Premium customers only.'

  const saveChanges = async (confirmed: RoomTransfer[]) => {
    setSaveError(null)
    setUnavailable([])
    try {
      const result = await save(
        {
          countryCode: country,
          name: name.trim(),
          percentage: pct,
          roomIds,
        },
        confirmed,
      )
      if (result.kind === 'reconfirm') {
        confirmTransfers(result.transfers, true, result.packageAdded)
        return
      }
      onDirtyChange(false)
      onSaved(result.package)
    } catch (e) {
      const cause = e instanceof Error ? e.cause : undefined
      if (cause instanceof UnavailableRooms) {
        setUnavailable(
          cause.roomIds.map((id) => {
            const room = allRooms.find((entry) => entry.id === id)
            return { id, name: room ? `${room.name}, ${room.branchName}` : id }
          }),
        )
      }
      const fields = refusedPackageFields(cause)
      if (Object.keys(fields).length) {
        setRefused({ errors: fields, at: typed })
        focusFirstError()
      } else setSaveError(e instanceof Error ? e.message : 'Could not save the package.')
    }
  }

  const confirmTransfers = (current: RoomTransfer[], changed = false, packageAdded = false) => {
    const names = current.map((r) => `${r.name} (${r.branchName}, currently in ${r.packageName})`)
    const assignments = names.length
      ? `${new Intl.ListFormat('en-GB').format(names)}. These rooms will leave their current packages. Existing bookings keep their price.`
      : 'The selected rooms no longer need to move from another package. Review the updated selection before saving.'
    askConfirm({
      title: changed ? 'Room assignments changed' : 'Move rooms to this package?',
      message: packageAdded
        ? `The package is added, but its rooms aren’t in it yet. ${assignments}`
        : assignments,
      confirmLabel: names.length ? 'Move rooms and save' : 'Save with current assignments',
      cancelLabel: 'Keep editing',
      onConfirm: () => saveChanges(current),
    })
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (saving) return
    setTried(true)
    if (Object.keys(validatePackage(name, percentage, pkg?.percentage)).length) {
      focusFirstError()
      return
    }
    if (transfers.length) confirmTransfers(transfers)
    else void saveChanges([])
  }

  return (
    <form ref={formRef} className={styles.form} onSubmit={onSubmit} noValidate>
      <p className={styles.note}>
        Fields marked * are required.
        {pkg ? ' Changes apply to new bookings; bookings already made keep their price.' : ''}
      </p>

      <TextField
        label="Package name"
        value={name}
        counter={PACKAGE_NAME_MAX}
        placeholder="e.g. Winter 10%"
        onChange={(e) => setName(e.target.value)}
        error={errors.name}
        autoComplete="off"
        required
      />

      {pkg || isAdded ? (
        // The rooms of a package are all in its country, so the country stays once the package exists.
        <div className={styles.readOnly}>
          <span className={styles.label}>Country</span>
          <span>{countryName(country)}</span>
        </div>
      ) : (
        <SelectField
          label="Country"
          required
          value={country}
          hint="A package is for rooms in one country."
          onChange={(e) => {
            setCountry(e.target.value as CountryCode)
            setRoomIds([])
          }}
        >
          {countries.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </SelectField>
      )}

      <TextField
        className={styles.percentage}
        label="Discount"
        value={percentage}
        suffix="%"
        inputMode="numeric"
        placeholder="e.g. 10"
        onChange={(e) => setPercentage(e.target.value)}
        error={errors.percentage}
        hint={example}
        autoComplete="off"
        required
      />

      {!choices.data && loadFailed(choices) ? (
        <LoadError query={choices}>Couldn’t load your rooms.</LoadError>
      ) : !choices.data ? (
        <LoadingText>Loading your rooms…</LoadingText>
      ) : rooms.length === 0 ? (
        <p className={styles.muted}>
          You have no rooms in {countryName(country)} yet. Add rooms in Branches and rooms, then
          choose them here.
        </p>
      ) : (
        <MultiSelect
          label="Rooms"
          options={options}
          value={roomIds}
          onChange={setRoomIds}
          hint="A room can have one package. If you select a room in another package, you’ll confirm the move before saving."
        />
      )}

      {unavailable.some(({ id }) => roomIds.includes(id)) ? (
        <ul className={styles.unavailable} aria-label="Unavailable room selections">
          {unavailable
            .filter(({ id }) => roomIds.includes(id))
            .map(({ id, name }) => (
              <li key={id}>
                <strong>{name}</strong> is no longer available to assign.
                <Button
                  variant="quiet"
                  size="small"
                  onClick={() => setRoomIds((ids) => ids.filter((value) => value !== id))}
                >
                  Remove {name} from selection
                </Button>
              </li>
            ))}
        </ul>
      ) : null}
      <SidePanelActions sticky>
        {saveError ? <Alert tone="error">{saveError}</Alert> : null}
        <Button variant="ghost" type="button" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" busy={saving} disabled={pkg ? !dirty && !saveError : false}>
          {pkg ? 'Save changes' : 'Add package'}
        </Button>
      </SidePanelActions>
    </form>
  )
}

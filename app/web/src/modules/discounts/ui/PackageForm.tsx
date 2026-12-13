import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { MultiSelect } from '@/headless/MultiSelect'
import { formatMoney } from '@/shared/format'
import { Alert, Button, SidePanelActions, TextField } from '@/shared/ui'
import { useRoomChoices, useSavePackage } from '../hooks/useDiscountPackages'
import type { DiscountPackage } from '../services/discountService'
import styles from './PackagePanel.module.css'
import { discounted, PACKAGE_NAME_MAX, parsePercentage, validatePackage } from './rules'

interface PackageFormProps {
  /** The package to edit; leave out to add a new one. */
  pkg?: DiscountPackage
  onCancel: () => void
  onSaved: (saved: DiscountPackage) => void
  /** Tells the screen when typing would be lost, so closing the panel can ask first. */
  onDirtyChange: (dirty: boolean) => void
}

/** W-07 form, inside the panel: name, discount, and the rooms that use it. */
export function PackageForm({ pkg, onCancel, onSaved, onDirtyChange }: PackageFormProps) {
  const { save, saving } = useSavePackage(pkg?.id)
  const choices = useRoomChoices()
  const startRooms = useMemo(() => pkg?.rooms.map((r) => r.id) ?? [], [pkg])
  const [name, setName] = useState(pkg?.name ?? '')
  const [percentage, setPercentage] = useState(pkg ? String(pkg.percentage) : '')
  const [roomIds, setRoomIds] = useState<string[]>(startRooms)
  // Checked live once Save has been tried, so a fixed field loses its error straight away.
  const [tried, setTried] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const formRef = useRef<HTMLFormElement>(null)

  const dirty =
    name !== (pkg?.name ?? '') ||
    percentage !== (pkg ? String(pkg.percentage) : '') ||
    roomIds.length !== startRooms.length ||
    roomIds.some((id) => !startRooms.includes(id))

  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange])
  useEffect(() => () => onDirtyChange(false), [onDirtyChange])

  const errors = tried ? validatePackage(name, percentage) : {}
  const rooms = choices.data ?? []
  const options = rooms.map((r) => ({
    value: r.id,
    label:
      r.packageId && r.packageId !== pkg?.id
        ? `${r.name}, ${r.branchName} (now in ${r.packageName})`
        : `${r.name}, ${r.branchName}`,
  }))

  // One worked example from the first chosen room, so the percentage reads as money.
  const pct = parsePercentage(percentage)
  const sample = rooms.find((r) => roomIds.includes(r.id))
  const example =
    sample && pct >= 1 && pct <= 100
      ? `${sample.name}: ${formatMoney(sample.nightlyPrice, sample.currency)} → ${formatMoney(
          discounted(sample.nightlyPrice, pct),
          sample.currency,
        )} a night for Premium customers.`
      : 'Off the nightly price, for Premium customers only.'

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setSaveError(null)
    setTried(true)
    if (Object.keys(validatePackage(name, percentage)).length) {
      requestAnimationFrame(() =>
        formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      )
      return
    }
    try {
      const saved = await save({ name: name.trim(), percentage: pct, roomIds })
      onDirtyChange(false)
      onSaved(saved)
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Could not save the package.')
    }
  }

  return (
    <form ref={formRef} className={styles.form} onSubmit={onSubmit} noValidate>
      <p className={styles.note}>
        Fields marked * are required.
        {pkg ? ' Changes apply to new bookings; bookings already made keep their price.' : ''}
      </p>
      {saveError ? <Alert tone="error">{saveError}</Alert> : null}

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

      {choices.isError ? (
        <Alert
          tone="error"
          action={
            <Button variant="secondary" size="small" onClick={() => void choices.refetch()}>
              Try again
            </Button>
          }
        >
          Couldn’t load your rooms.
        </Alert>
      ) : choices.isPending ? (
        <p className={styles.muted} role="status">
          Loading your rooms…
        </p>
      ) : rooms.length === 0 ? (
        <p className={styles.muted}>
          You have no rooms yet. Add rooms in Branches and rooms, then choose them here.
        </p>
      ) : (
        <MultiSelect
          label="Rooms"
          options={options}
          value={roomIds}
          onChange={setRoomIds}
          hint="A room can have one package. Choosing a room that has another package moves it here."
        />
      )}

      <SidePanelActions>
        <Button variant="secondary" type="button" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" busy={saving} disabled={pkg ? !dirty : false}>
          {pkg ? 'Save changes' : 'Add package'}
        </Button>
      </SidePanelActions>
    </form>
  )
}

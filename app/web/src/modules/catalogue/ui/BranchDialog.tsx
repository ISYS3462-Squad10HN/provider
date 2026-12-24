import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
} from 'react'
import { Combobox } from '@/headless/Combobox'
import { ConfirmDialog, useConfirmDialog } from '@/headless/ConfirmDialog'
import { countries } from '@/shared/config/countries'
import { Alert, Button, SelectField, TextField } from '@/shared/ui'
import { useCities, useSaveBranch } from '../hooks/useBranches'
import type { Branch, CountryCode } from '../services/catalogueService'
import styles from './BranchDialog.module.css'
import { NAME_MAX, refusedBranchFields, validateBranch, type BranchFieldErrors } from './rules'

interface BranchDialogProps {
  open: boolean
  /** The branch to edit; leave out to add a new one. */
  branch?: Branch
  onClose: () => void
  onSaved: (branch: Branch) => void
}

/** D-07: add a branch, or edit one. Native <dialog>: focus stays inside and returns on close. */
export function BranchDialog({ open, branch, onClose, onSaved }: BranchDialogProps) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog ref={ref} className={`dialog ${styles.dialog}`} aria-labelledby="branch-dialog-title">
      {/* Mounted only while open, so every opening starts from the saved values. */}
      {open ? (
        <BranchFields branch={branch} onClose={onClose} onSaved={onSaved} dialog={ref} />
      ) : null}
    </dialog>
  )
}

function BranchFields({
  branch,
  onClose,
  onSaved,
  dialog,
}: Omit<BranchDialogProps, 'open'> & { dialog: RefObject<HTMLDialogElement | null> }) {
  const { save, saving } = useSaveBranch(branch?.id)
  const formId = useId()
  const [name, setName] = useState(branch?.name ?? '')
  const [country, setCountry] = useState<CountryCode>(branch?.countryCode ?? 'JP')
  const [cityId, setCityId] = useState(branch?.city.id ?? '')
  const [address, setAddress] = useState(branch?.address ?? '')
  // Checked live once Save has been tried, so a fixed field loses its error straight away.
  const [tried, setTried] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const cities = useCities(country)
  const formRef = useRef<HTMLFormElement>(null)

  const dirty =
    name !== (branch?.name ?? '') ||
    country !== (branch?.countryCode ?? 'JP') ||
    cityId !== (branch?.city.id ?? '') ||
    address !== (branch?.address ?? '')

  // Cancel and Esc close at once when nothing was typed; otherwise they ask first, with the same question as
  // the room form and the package form (DESIGN.md §8.9).
  const discard = useConfirmDialog()
  const { open: askDiscard } = discard
  const close = useCallback(() => {
    if (saving) return
    if (!dirty) return onClose()
    askDiscard({
      title: 'Discard your changes?',
      message: branch
        ? `${branch.name} stays as it was before you started editing.`
        : 'The new branch is not added.',
      confirmLabel: 'Discard changes',
      cancelLabel: 'Keep editing',
      danger: true,
      onConfirm: onClose,
    })
  }, [saving, dirty, onClose, askDiscard, branch])

  useEffect(() => {
    const el = dialog.current
    if (!el) return
    const onCancel = (event: Event) => {
      event.preventDefault()
      // The discard question is a dialog of its own; its Esc is handled there.
      if (event.target === el) close()
    }
    el.addEventListener('cancel', onCancel)
    return () => el.removeEventListener('cancel', onCancel)
  }, [dialog, close])

  // Chrome blocks Esc only once until the next click or key press, so a second Esc can close the dialog anyway.
  // With typing still unsaved, open it again at once and keep the discard question on top of it.
  // (Closing on purpose unmounts this part first, so this never runs then.)
  const dirtyRef = useRef(dirty)
  useEffect(() => {
    dirtyRef.current = dirty
  }, [dirty])
  useEffect(() => {
    const el = dialog.current
    if (!el) return
    const onForcedClose = () => {
      if (!dirtyRef.current) return
      el.showModal()
      el.querySelectorAll('dialog[open]').forEach((question) => {
        const d = question as HTMLDialogElement
        d.close()
        d.showModal()
      })
    }
    el.addEventListener('close', onForcedClose)
    return () => el.removeEventListener('close', onForcedClose)
  }, [dialog])

  // What the service refused, until something in the form is changed.
  const [refused, setRefused] = useState<{ errors: BranchFieldErrors; at: string } | null>(null)
  const typed = JSON.stringify([name, country, cityId, address])
  const errors: BranchFieldErrors = {
    ...(refused?.at === typed ? refused.errors : {}),
    ...(tried ? validateBranch(name, cityId, address) : {}),
  }
  const focusFirstError = () =>
    requestAnimationFrame(() =>
      formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
    )
  const currency = countries.find((c) => c.code === country)!.currency

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setSaveError(null)
    setTried(true)
    const found = validateBranch(name, cityId, address)
    if (Object.keys(found).length) {
      focusFirstError()
      return
    }
    try {
      const saved = await save({
        name: name.trim(),
        countryCode: country,
        cityId,
        address: address.trim(),
      })
      onSaved(saved)
    } catch (e) {
      const fields = refusedBranchFields(e instanceof Error ? e.cause : undefined)
      if (Object.keys(fields).length) {
        setRefused({ errors: fields, at: typed })
        focusFirstError()
      } else setSaveError(e instanceof Error ? e.message : 'Could not save the branch.')
    }
  }

  return (
    <form id={formId} ref={formRef} className={styles.form} onSubmit={onSubmit} noValidate>
      <h2 id="branch-dialog-title">{branch ? 'Edit branch' : 'Add a branch'}</h2>
      <p className={styles.note}>Fields marked * are required.</p>

      <TextField
        label="Branch name"
        value={name}
        counter={NAME_MAX}
        placeholder="e.g. Osaka Namba"
        onChange={(e) => setName(e.target.value)}
        error={errors.name}
        autoComplete="off"
        required
      />

      {branch ? (
        // Room prices are in the country's currency, so the country stays once the branch exists.
        <div className={styles.readOnly}>
          <span className={styles.label}>Country</span>
          <span>
            {countries.find((c) => c.code === branch.countryCode)?.name}. Prices in {currency}.
          </span>
        </div>
      ) : (
        <SelectField
          label="Country"
          required
          value={country}
          onChange={(e) => {
            setCountry(e.target.value as CountryCode)
            setCityId('')
          }}
        >
          {/* The currency rides in the option, so no note is needed under the field. */}
          {countries.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name} (prices in {c.currency})
            </option>
          ))}
        </SelectField>
      )}

      <Combobox
        // Starts empty again for another country.
        key={country}
        label="City"
        many="cities"
        options={(cities.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
        value={cityId}
        onChange={setCityId}
        placeholder={cities.isPending ? 'Loading cities…' : 'Type to find a city'}
        hint={cities.isError ? 'Couldn’t load the cities. Close and try again.' : undefined}
        error={errors.city}
        disabled={cities.isPending}
        required
      />

      <TextField
        label="Address"
        value={address}
        placeholder="e.g. 2-14-7 Namba, Chuo-ku"
        onChange={(e) => setAddress(e.target.value)}
        error={errors.address}
        autoComplete="street-address"
        required
      />

      {saveError ? <Alert tone="error">{saveError}</Alert> : null}
      <div className="dialog__actions">
        <Button variant="ghost" type="button" onClick={close} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" busy={saving} disabled={branch ? !dirty : false}>
          {branch ? 'Save changes' : 'Add branch'}
        </Button>
      </div>
      <ConfirmDialog state={discard} />
    </form>
  )
}

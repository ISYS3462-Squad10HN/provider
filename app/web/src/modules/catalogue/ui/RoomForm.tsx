import { useEffect, useRef, useState, type ComponentProps, type FormEvent } from 'react'
import { Link, useBlocker, useLocation, useNavigate, useParams } from 'react-router'
import { ConfirmDialog, useConfirmDialog } from '@/headless/ConfirmDialog'
import { ImageUploader, type PickedImage } from '@/headless/ImageUploader'
import { MultiSelect } from '@/headless/MultiSelect'
import type { PackageSummary } from '@/modules/discounts'
import { formatDate, formatMoney } from '@/shared/format'
import { loadFailed } from '@/shared/http/loadError'
import {
  Alert,
  Breadcrumbs,
  Button,
  InlineNote,
  LoadError,
  LoadingText,
  PageHeader,
  PageLink,
  SelectField,
  TextAreaField,
  TextField,
  buttonClassName,
} from '@/shared/ui'
import { useBranch } from '../hooks/useBranches'
import {
  useRoomForm,
  useRoomOptions,
  useSaveRoom,
  type RoomDraft,
  type RoomOptions,
} from '../hooks/useRoom'
import type { Branch, Room, RoomType } from '../services/catalogueService'
import { amenities, bedTypes } from './options'
import styles from './RoomForm.module.css'
import {
  DESCRIPTION_MAX,
  digits,
  NAME_MAX,
  refusedRoomFields,
  validateRoom,
  type RoomFieldErrors,
} from './rules'

const currencySign: Record<string, string> = { JPY: '¥', KRW: '₩', USD: '$' }

const packageLabel = ({ name, status, startedAt }: PackageSummary) =>
  status === 'ENDED'
    ? `${name} (ended, no discount)`
    : status === 'SCHEDULED'
      ? `${name} (from ${formatDate(startedAt)})`
      : name

function Loading({ title, what }: { title: string; what: string }) {
  return (
    <div className={styles.column}>
      <PageHeader title={title} />
      <LoadingText>Loading {what}…</LoadingText>
    </div>
  )
}

function NotLoaded({
  title,
  what,
  query,
}: {
  title: string
  what: string
  query: ComponentProps<typeof LoadError>['query']
}) {
  return (
    <div className={styles.column}>
      <PageHeader title={title} />
      <LoadError query={query}>Couldn’t load {what}.</LoadError>
    </div>
  )
}

/** W-05: edit one room of a branch. */
export function RoomForm() {
  const { branchId = '', roomId = '' } = useParams()
  const { branch, room, packages, partnerNetwork } = useRoomForm(branchId, roomId)
  // Set when the room was just added (NewRoomForm moves here after the first save).
  const justSaved = (useLocation().state as { savedAt?: string } | null)?.savedAt ?? null

  // Only when it never loaded: a failed refresh must not take the form, and what was typed in it, off the screen.
  if (!branch.data && loadFailed(branch))
    return <NotLoaded title="Room" what="this branch" query={branch} />
  if (!room.data && loadFailed(room))
    return <NotLoaded title="Room" what="this room" query={room} />
  if (!branch.data || !room.data) return <Loading title="Room" what="room" />
  return (
    <RoomFields
      key={room.data.id}
      branch={branch.data}
      room={room.data}
      packages={packages}
      partnerNetwork={partnerNetwork}
      justSaved={justSaved}
    />
  )
}

/** W-05: add a room to a branch. Same form, empty, in the branch's currency. */
export function NewRoomForm() {
  const { branchId = '' } = useParams()
  const branch = useBranch(branchId)
  const { packages, partnerNetwork } = useRoomOptions(branch.data?.countryCode)

  if (!branch.data && loadFailed(branch))
    return <NotLoaded title="New room" what="this branch" query={branch} />
  if (!branch.data) return <Loading title="New room" what="branch" />
  const blank: Room = {
    id: '',
    branchId,
    name: '',
    description: '',
    type: 'DOUBLE_BED',
    count: 0,
    maxGuests: 0,
    nightlyPrice: 0,
    currency: branch.data.currency,
    amenities: [],
    discountPackageId: null,
    onPartnerSites: false,
    photos: [],
  }
  return (
    <RoomFields
      branch={branch.data}
      room={blank}
      isNew
      packages={packages}
      partnerNetwork={partnerNetwork}
      justSaved={null}
    />
  )
}

interface RoomFieldsProps extends RoomOptions {
  branch: Branch
  room: Room
  /** An empty form that adds the room on Save. */
  isNew?: boolean
  /** When the last save happened, if it was on the page before this one. */
  justSaved: string | null
}

function RoomFields({
  branch,
  room,
  isNew,
  packages: packageList,
  partnerNetwork,
  justSaved,
}: RoomFieldsProps) {
  // Ended ones too: a room may still have one.
  const packages = packageList.data ?? []
  // Undefined until the subscription service has answered (or when it can't): not the same as "no".
  const partnerNetworkActive = partnerNetwork.data?.active
  const partnerNetworkUnknown = !partnerNetwork.data && loadFailed(partnerNetwork)
  const { save, saving } = useSaveRoom(branch.id, isNew ? undefined : room.id, branch.countryCode)
  const leave = useConfirmDialog()
  const navigate = useNavigate()
  const formRef = useRef<HTMLFormElement>(null)
  const branchPath = `/branches/${encodeURIComponent(branch.id)}`
  // New fields start empty, not at 0.
  const startValue = (n: number) => (isNew ? '' : String(n))
  // Rooms from before local prices are still in US dollars, and a save is always in the branch's currency. The old
  // amount would become 120 yen instead of 120 dollars, so the price is asked for again.
  const askNewPrice =
    room.currency === branch.currency
      ? undefined
      : `Now ${formatMoney(room.nightlyPrice, room.currency)}. Enter the price in ${branch.currency} to save this room.`

  const [name, setName] = useState(room.name)
  const [description, setDescription] = useState(room.description)
  const [type, setType] = useState<RoomType>(room.type)
  const [count, setCount] = useState(startValue(room.count))
  const [guests, setGuests] = useState(startValue(room.maxGuests))
  const [price, setPrice] = useState(
    isNew || askNewPrice ? '' : room.nightlyPrice.toLocaleString('en'),
  )
  const [chosen, setChosen] = useState(room.amenities)
  const [packageId, setPackageId] = useState(room.discountPackageId ?? '')
  const [shared, setShared] = useState(room.onPartnerSites)
  // Without a subscription no room is shared. While that isn't known yet, the room keeps what it has, so saving
  // another change never takes it off the partner sites.
  const onPartnerSites = shared && partnerNetworkActive !== false
  const [photos, setPhotos] = useState<PickedImage[]>(() =>
    room.photos.map((p) => ({
      id: p.id,
      name: p.name,
      previewUrl: p.url,
      description: p.description,
    })),
  )
  // Checked live once Save has been tried, so a fixed field loses its error straight away.
  const [tried, setTried] = useState(false)
  // What the service refused, until something in the form is changed.
  const [refused, setRefused] = useState<{ errors: RoomFieldErrors; at: string } | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [savedAt, setSavedAt] = useState<string | null>(justSaved)
  const [failedAttempts, setFailedAttempts] = useState(0)

  // After a save with errors, put the receptionist on the first field that needs fixing.
  useEffect(() => {
    if (failedAttempts)
      formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [failedAttempts])

  const draft: RoomDraft = {
    name: name.trim(),
    description: description.trim(),
    type,
    count: Number(digits(count)),
    maxGuests: Number(digits(guests)),
    nightlyPrice: Number(digits(price)),
    amenities: chosen,
    discountPackageId: packageId || null,
    onPartnerSites,
  }
  const photoState = (list: PickedImage[]) => list.map((p) => [p.id, p.description.trim()])
  const snapshot = JSON.stringify([{ ...draft, onPartnerSites: shared }, photoState(photos)])
  const [savedSnapshot, setSavedSnapshot] = useState(snapshot)
  const dirty = snapshot !== savedSnapshot
  const errors: RoomFieldErrors = {
    ...(refused?.at === snapshot ? refused.errors : {}),
    ...(tried ? validateRoom({ name, description, count, guests, price }) : {}),
  }

  // Leaving with unsaved changes asks first: links inside the app, and closing or reloading the tab.
  // Not when a new room was just added and the form moves on to its own address.
  const movingOn = useRef(false)
  const blocker = useBlocker(() => dirty && !saving && !movingOn.current)
  const blockerRef = useRef(blocker)
  useEffect(() => {
    blockerRef.current = blocker
  })
  const { open: openLeave } = leave
  useEffect(() => {
    if (blocker.state !== 'blocked') return
    openLeave({
      // Same question everywhere typing could be lost (room form, branch dialog, package form).
      title: 'Discard your changes?',
      message: isNew
        ? 'The new room is not added.'
        : `${room.name} stays as it was before you started editing.`,
      confirmLabel: 'Discard changes',
      cancelLabel: 'Keep editing',
      danger: true,
      onConfirm: () => blockerRef.current.proceed?.(),
      onCancel: () => blockerRef.current.reset?.(),
    })
  }, [blocker.state, openLeave, room.name, isNew])

  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setSaveError(null)
    const found = validateRoom({ name, description, count, guests, price })
    setTried(true)
    if (Object.keys(found).length) {
      setFailedAttempts((n) => n + 1)
      return
    }
    try {
      const saved = await save(draft, photos)
      if (isNew) {
        movingOn.current = true
        navigate(`${branchPath}/rooms/${encodeURIComponent(saved.id)}/edit`, {
          replace: true,
          state: { savedAt: new Date().toISOString() },
        })
        return
      }
      const savedPhotos = saved.photos.map((p) => ({
        id: p.id,
        name: p.name,
        previewUrl: p.url,
        description: p.description,
      }))
      setPhotos(savedPhotos)
      setShared(draft.onPartnerSites)
      setSavedSnapshot(JSON.stringify([draft, photoState(savedPhotos)]))
      setSavedAt(new Date().toISOString())
    } catch (e) {
      const fields = refusedRoomFields(e instanceof Error ? e.cause : undefined)
      if (Object.keys(fields).length) {
        setRefused({ errors: fields, at: snapshot })
        setFailedAttempts((n) => n + 1)
      } else setSaveError(e instanceof Error ? e.message : 'Could not save the room.')
    }
  }

  return (
    <div className={styles.column}>
      <PageHeader
        title={isNew ? 'New room' : room.name}
        above={
          <Breadcrumbs
            items={[
              { label: 'Branches and rooms', to: '/branches' },
              { label: branch.name, to: branchPath },
            ]}
          />
        }
      />

      <form id="room-form" ref={formRef} className={styles.form} onSubmit={onSubmit} noValidate>
        <section className={styles.section} aria-labelledby="room-details">
          <h2 id="room-details">Details</h2>
          <p className={styles.hint}>Fields marked * are required.</p>
          <TextField
            label="Room name"
            value={name}
            counter={NAME_MAX}
            onChange={(e) => setName(e.target.value)}
            error={errors.name}
            required
          />
          <TextAreaField
            label="Description (optional)"
            value={description}
            counter={DESCRIPTION_MAX}
            onChange={(e) => setDescription(e.target.value)}
            error={errors.description}
          />
          <div className={styles.grid}>
            <SelectField
              label="Bed type"
              required
              value={type}
              onChange={(e) => setType(e.target.value as RoomType)}
            >
              {bedTypes.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </SelectField>
            <TextField
              label="Guests per room"
              inputMode="numeric"
              value={guests}
              onChange={(e) => setGuests(e.target.value)}
              error={errors.guests}
              required
            />
            <TextField
              label="Number of rooms"
              inputMode="numeric"
              value={count}
              onChange={(e) => setCount(e.target.value)}
              error={errors.count}
              required
            />
            <TextField
              label="Price per night"
              inputMode="numeric"
              prefix={currencySign[branch.currency] ?? branch.currency}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              error={errors.price && !price.trim() ? (askNewPrice ?? errors.price) : errors.price}
              hint={askNewPrice}
              required
            />
          </div>
        </section>

        <section className={styles.section} aria-labelledby="room-amenities">
          <h2 id="room-amenities">Amenities</h2>
          <MultiSelect
            label="Amenities"
            hideLegend
            options={amenities}
            value={chosen}
            onChange={setChosen}
          />
        </section>

        <section className={styles.section} aria-labelledby="room-photos">
          <h2 id="room-photos">Photos</h2>
          <ImageUploader
            label="Room photos"
            initial={room.photos}
            onChange={setPhotos}
            key={savedAt ?? 'initial'}
          />
        </section>

        <section className={styles.section} aria-labelledby="room-discount">
          <h2 id="room-discount">Premium discount</h2>
          <SelectField
            className={styles.narrow}
            label="Package"
            value={packageId}
            onChange={(e) => setPackageId(e.target.value)}
            hint="Premium guests only. Existing bookings keep their price."
            error={errors.package}
          >
            <option value="">No discount</option>
            {/* The room's own package before the list has loaded, or when it isn't on it. */}
            {packageId && !packages.some((p) => p.id === packageId) ? (
              <option value={packageId}>Current package</option>
            ) : null}
            {/* The service takes only a package that runs now; a scheduled one gets its rooms on its own page. */}
            {packages
              .filter((p) => p.status === 'ACTIVE' || p.id === room.discountPackageId)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {packageLabel(p)}
                </option>
              ))}
          </SelectField>
          {!packageList.data && loadFailed(packageList) ? (
            <LoadError tone="warning" query={packageList}>
              Couldn’t load your discount packages.
            </LoadError>
          ) : null}
        </section>

        <section className={styles.section} aria-labelledby="room-partners">
          <h2 id="room-partners">Partner booking sites</h2>
          <div className={styles.check}>
            <input
              id="room-on-partner-sites"
              type="checkbox"
              checked={onPartnerSites}
              disabled={!partnerNetworkActive}
              onChange={(e) => setShared(e.target.checked)}
              aria-describedby={
                partnerNetworkActive === false || partnerNetworkUnknown
                  ? 'room-on-partner-sites-hint'
                  : undefined
              }
            />
            <label htmlFor="room-on-partner-sites">Show this room on partner booking sites</label>
          </div>
          {partnerNetworkActive !== false ? null : (
            <>
              <p id="room-on-partner-sites-hint" className={styles.hint}>
                Needs a Partner network subscription.
              </p>
              <PageLink to="/subscription">See Partner network</PageLink>
            </>
          )}
          {partnerNetworkUnknown ? (
            <div id="room-on-partner-sites-hint">
              <LoadError tone="warning" query={partnerNetwork}>
                Couldn’t check your Partner network subscription, so this can’t be changed now.
              </LoadError>
            </div>
          ) : null}
        </section>

        <div className={styles.saveBar}>
          {/* Next to the button that was pressed, so it is seen wherever the page is scrolled. */}
          {saveError ? (
            <div className={styles.saveError}>
              <Alert tone="error">{saveError}</Alert>
            </div>
          ) : null}
          <div className={styles.saveInner}>
            {/* Underlined Cancel, the same in every form (Minh, 13 Dec). */}
            <Link to={branchPath} className={buttonClassName('ghost')}>
              Cancel
            </Link>
            <span className={styles.saveState}>
              {dirty ? 'Unsaved changes' : savedAt ? <InlineNote>Saved just now</InlineNote> : null}
            </span>
            <Button type="submit" busy={saving} disabled={!dirty}>
              {isNew ? 'Add room' : 'Save changes'}
            </Button>
          </div>
        </div>
      </form>

      <ConfirmDialog state={leave} />
    </div>
  )
}

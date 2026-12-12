import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useBlocker, useLocation, useNavigate, useParams } from 'react-router'
import { ConfirmDialog, useConfirmDialog } from '@/headless/ConfirmDialog'
import { ImageUploader, type PickedImage } from '@/headless/ImageUploader'
import { MultiSelect } from '@/headless/MultiSelect'
import {
  Alert,
  Breadcrumbs,
  Button,
  InlineNote,
  PageHeader,
  SelectField,
  TextAreaField,
  TextField,
} from '@/shared/ui'
import { useBranch } from '../hooks/useBranches'
import { useRoomForm, useRoomOptions, useSaveRoom, type RoomDraft } from '../hooks/useRoom'
import type { Room, RoomType } from '../services/catalogueService'
import { amenities, bedTypes } from './options'
import styles from './RoomForm.module.css'

type FieldErrors = Partial<Record<'name' | 'description' | 'count' | 'guests' | 'price', string>>

const NAME_MAX = 100
const DESCRIPTION_MAX = 1000

const currencySign: Record<string, string> = { JPY: '¥', KRW: '₩', USD: '$' }

function Loading({ title, what }: { title: string; what: string }) {
  return (
    <div className={styles.column}>
      <PageHeader title={title} />
      <p className={styles.loading} role="status">
        Loading {what}…
      </p>
    </div>
  )
}

function LoadError({ title, what, retry }: { title: string; what: string; retry: () => void }) {
  return (
    <div className={styles.column}>
      <PageHeader title={title} />
      <Alert
        tone="error"
        action={
          <Button variant="secondary" size="small" onClick={retry}>
            Try again
          </Button>
        }
      >
        Couldn’t load {what}.
      </Alert>
    </div>
  )
}

/** W-05: edit one room of a branch. */
export function RoomForm() {
  const { branchId = '', roomId = '' } = useParams()
  const { room, packages, partnerNetworkActive } = useRoomForm(branchId, roomId)
  // Set when the room was just added (NewRoomForm moves here after the first save).
  const justSaved = (useLocation().state as { savedAt?: string } | null)?.savedAt ?? null

  if (room.isPending) return <Loading title="Room" what="room" />
  if (room.isError)
    return <LoadError title="Room" what="this room" retry={() => void room.refetch()} />
  return (
    <RoomFields
      key={room.data.id}
      room={room.data}
      packages={packages}
      partnerNetworkActive={partnerNetworkActive}
      justSaved={justSaved}
    />
  )
}

/** W-05: add a room to a branch. Same form, empty, in the branch's currency. */
export function NewRoomForm() {
  const { branchId = '' } = useParams()
  const branch = useBranch(branchId)
  const { packages, partnerNetworkActive } = useRoomOptions()

  if (branch.isPending) return <Loading title="New room" what="branch" />
  if (branch.isError)
    return <LoadError title="New room" what="this branch" retry={() => void branch.refetch()} />
  const blank: Room = {
    id: '',
    branchId,
    branchName: branch.data.name,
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
      room={blank}
      isNew
      packages={packages}
      partnerNetworkActive={partnerNetworkActive}
      justSaved={null}
    />
  )
}

interface RoomFieldsProps {
  room: Room
  /** An empty form that adds the room on Save. */
  isNew?: boolean
  packages: { id: string; name: string }[]
  partnerNetworkActive: boolean
  /** When the last save happened, if it was on the page before this one. */
  justSaved: string | null
}

const digits = (value: string) => value.replace(/[\s,]/g, '')

const wholeNumber = (value: string) => /^\d+$/.test(digits(value)) && Number(digits(value)) >= 1

function validate(f: {
  name: string
  description: string
  count: string
  guests: string
  price: string
}): FieldErrors {
  const errors: FieldErrors = {}
  if (!f.name.trim()) errors.name = 'Enter a room name.'
  else if (f.name.trim().length > NAME_MAX) errors.name = `Use ${NAME_MAX} characters or fewer.`
  if (f.description.length > DESCRIPTION_MAX)
    errors.description = `Use ${DESCRIPTION_MAX} characters or fewer.`
  if (!wholeNumber(f.count)) errors.count = 'Enter a whole number, 1 or more.'
  if (!wholeNumber(f.guests)) errors.guests = 'Enter a whole number, 1 or more.'
  if (!wholeNumber(f.price)) errors.price = 'Enter a whole number, without the currency sign.'
  return errors
}

function RoomFields({ room, isNew, packages, partnerNetworkActive, justSaved }: RoomFieldsProps) {
  const { save, saving } = useSaveRoom(room.branchId, isNew ? undefined : room.id)
  const leave = useConfirmDialog()
  const navigate = useNavigate()
  const formRef = useRef<HTMLFormElement>(null)
  const branchPath = `/branches/${encodeURIComponent(room.branchId)}`
  // New fields start empty, not at 0.
  const startValue = (n: number) => (isNew ? '' : String(n))

  const [name, setName] = useState(room.name)
  const [description, setDescription] = useState(room.description)
  const [type, setType] = useState<RoomType>(room.type)
  const [count, setCount] = useState(startValue(room.count))
  const [guests, setGuests] = useState(startValue(room.maxGuests))
  const [price, setPrice] = useState(isNew ? '' : room.nightlyPrice.toLocaleString('en'))
  const [chosen, setChosen] = useState(room.amenities)
  const [packageId, setPackageId] = useState(room.discountPackageId ?? '')
  const [onPartnerSites, setOnPartnerSites] = useState(room.onPartnerSites && partnerNetworkActive)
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
  const errors: FieldErrors = tried ? validate({ name, description, count, guests, price }) : {}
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
  const snapshot = JSON.stringify([draft, photoState(photos)])
  const [savedSnapshot, setSavedSnapshot] = useState(snapshot)
  const dirty = snapshot !== savedSnapshot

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
      title: 'Leave without saving?',
      message: isNew
        ? 'This room has not been added yet. What you entered will be lost.'
        : `Your changes to ${room.name} will be lost.`,
      confirmLabel: 'Leave without saving',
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
    const found = validate({ name, description, count, guests, price })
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
      setSavedSnapshot(JSON.stringify([draft, photoState(savedPhotos)]))
      setSavedAt(new Date().toISOString())
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Could not save the room.')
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
              { label: room.branchName, to: branchPath },
            ]}
          />
        }
      />

      <form id="room-form" ref={formRef} className={styles.form} onSubmit={onSubmit} noValidate>
        {saveError ? <Alert tone="error">{saveError}</Alert> : null}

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
              prefix={currencySign[room.currency] ?? room.currency}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              error={errors.price}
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
          >
            <option value="">No discount</option>
            {packages.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </SelectField>
        </section>

        <section className={styles.section} aria-labelledby="room-partners">
          <h2 id="room-partners">Partner booking sites</h2>
          <div className={styles.check}>
            <input
              id="room-on-partner-sites"
              type="checkbox"
              checked={onPartnerSites}
              disabled={!partnerNetworkActive}
              onChange={(e) => setOnPartnerSites(e.target.checked)}
              aria-describedby={partnerNetworkActive ? undefined : 'room-on-partner-sites-hint'}
            />
            <label htmlFor="room-on-partner-sites">Show this room on partner booking sites</label>
          </div>
          {partnerNetworkActive ? null : (
            <p id="room-on-partner-sites-hint" className={styles.hint}>
              Needs a Partner network subscription. <Link to="/subscription">Subscribe</Link>
            </p>
          )}
        </section>

        <div className={styles.saveBar}>
          <div className={styles.saveInner}>
            <Link to={branchPath} className={styles.cancel}>
              Cancel
            </Link>
            <span className={styles.saveState}>
              {dirty ? 'Unsaved changes' : savedAt ? <InlineNote>Saved just now</InlineNote> : null}
            </span>
            <Button type="submit" busy={saving} disabled={!dirty}>
              {isNew ? 'Add room' : 'Save'}
            </Button>
          </div>
        </div>
      </form>

      <ConfirmDialog state={leave} />
    </div>
  )
}

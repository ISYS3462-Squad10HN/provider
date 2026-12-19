import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  Alert,
  ArchiveBoxPicture,
  StatusMark,
  type StatusKind,
  CheckIcon,
  LoadingText,
  PageMessage,
  ArchiveButton,
  ExternalIcon,
  BankCardPicture,
  BellPicture,
  BrokenLinkPicture,
  ChecklistPicture,
  ClosedSignPicture,
  HourglassPicture,
  KeyPicture,
  MagnifierPicture,
  MailDonePicture,
  MailPicture,
  PriceTagPicture,
  ProfileCardPicture,
  ReceiptCancelledPicture,
  ReceiptDonePicture,
  SignpostPicture,
  StarPicture,
  ArchiveIcon,
  BedPicture,
  BrandLockup,
  Breadcrumbs,
  BuildingPicture,
  Button,
  buttonClassName,
  CalendarPicture,
  CoinIcon,
  EmptyState,
  FactList,
  GlobeIcon,
  PageLink,
  PencilIcon,
  RemoveIcon,
  UploadIcon,
  ValueBox,
  PinIcon,
  PlusIcon,
  RoomThumb,
  CopyButton,
  IconButton,
  InlineNote,
  NoticeCard,
  NorenMark,
  SearchField,
  SelectField,
  Tabs,
  TextAreaField,
  TextField,
  type ButtonVariant,
} from '@/shared/ui'
import room1 from './photos/room-1.jpg'
import room2 from './photos/room-2.jpg'
import { contrastRatio, tokenValue } from './contrast'
import { NavIcon } from '@/app/NavIcon'
import { DiscountTile, StatusWord } from '@/modules/discounts/ui/parts'
import { PaymentStatusWord, PlanStatus, YearBar } from '@/modules/subscription/ui/parts'
import { PasswordRules } from '@/modules/auth'
import { LogoField } from '@/modules/profile/ui/LogoField'
import styles from './TokenSheetPage.module.css'

// Development-only page (/dev/tokens): every design token and shared component in one place.

interface Swatch {
  token: string
  /** Token of the surface it is read against, and the ratio it needs (4.5 text, 3 marks and borders). */
  on?: string
  need?: number
  /** Token used for text drawn on the chip itself. */
  textOnChip?: string
}

const SWATCH_GROUPS: { title: string; swatches: Swatch[] }[] = [
  {
    title: 'Neutrals: page, text and lines',
    swatches: [
      { token: '--page', textOnChip: '--ink' },
      { token: '--band', textOnChip: '--ink' },
      { token: '--soft', textOnChip: '--ink' },
      { token: '--ink', on: '--page', need: 4.5, textOnChip: '--page' },
      { token: '--ink-hover', textOnChip: '--page' },
      { token: '--ink-2', on: '--page', need: 4.5, textOnChip: '--page' },
      { token: '--line', textOnChip: '--ink' },
      { token: '--row-line', textOnChip: '--ink' },
      { token: '--line-strong', textOnChip: '--ink' },
      { token: '--field', on: '--page', need: 3, textOnChip: '--page' },
    ],
  },
  {
    title: 'Indigo: logo, main action, links, active markers',
    swatches: [
      { token: '--brand', textOnChip: '--on-brand' },
      { token: '--brand-hover', textOnChip: '--on-brand' },
      { token: '--brand-pressed', textOnChip: '--on-brand' },
      { token: '--brand-text', on: '--page', need: 4.5, textOnChip: '--page' },
      { token: '--brand-soft', textOnChip: '--brand-text' },
    ],
  },
  {
    title: 'Gold: counts and Premium',
    swatches: [
      { token: '--gold', textOnChip: '--on-gold' },
      { token: '--on-gold', on: '--gold', need: 4.5, textOnChip: '--gold' },
      { token: '--gold-text', on: '--page', need: 4.5, textOnChip: '--page' },
    ],
  },
  {
    title: 'Notice pictures (never indigo)',
    swatches: [
      { token: '--pic-paper', textOnChip: '--ink' },
      { token: '--pic-edge', textOnChip: '--ink' },
      { token: '--pic-strip', textOnChip: '--on-gold' },
      { token: '--pic-square', textOnChip: '--ink' },
      { token: '--pic-dark', textOnChip: '--page' },
    ],
  },
  {
    title: 'Status colours (text on its soft fill)',
    swatches: ['success', 'warning', 'info', 'error'].flatMap((tone) => [
      { token: `--${tone}-soft`, textOnChip: `--${tone}-text` },
      { token: `--${tone}-text`, on: `--${tone}-soft`, need: 4.5, textOnChip: `--${tone}-soft` },
    ]),
  },
]

function SwatchCard({ swatch }: { swatch: Swatch }) {
  // Read at render time: the stylesheet is loaded before the app renders.
  const hex = tokenValue(swatch.token)
  const ratio = swatch.on ? contrastRatio(hex, tokenValue(swatch.on)) : undefined
  const chipText = swatch.textOnChip ? tokenValue(swatch.textOnChip) : ''
  const passes = ratio === undefined || ratio >= (swatch.need ?? 0)
  return (
    <div className={styles.swatch}>
      <div className={styles.chip} style={{ background: `var(${swatch.token})`, color: chipText }}>
        Aa
      </div>
      <div className={styles.swatchText}>
        <code>{swatch.token}</code>
        <span>{hex}</span>
        {ratio !== undefined ? (
          <span className={passes ? styles.pass : styles.fail}>
            {ratio.toFixed(2)}:1 on {swatch.on}{' '}
            {passes ? `✓ (needs ${swatch.need})` : `✗ needs ${swatch.need}`}
          </span>
        ) : null}
      </div>
    </div>
  )
}

interface Pair {
  fg: string
  bg: string
  need: number
  use: string
}

const PAIRS: Pair[] = [
  { fg: '--on-brand', bg: '--brand', need: 4.5, use: 'Approve booking, Sign in' },
  { fg: '--on-brand', bg: '--brand-hover', need: 4.5, use: 'Indigo button, hovered' },
  { fg: '--brand-text', bg: '--page', need: 4.5, use: 'Text links (Renew)' },
  { fg: '--brand-text', bg: '--brand-soft', need: 4.5, use: 'Initials in the account circle' },
  { fg: '--on-gold', bg: '--gold', need: 4.5, use: 'Pending count, waiting clock hands' },
  { fg: '--gold-text', bg: '--page', need: 4.5, use: 'Premium label and discount' },
  { fg: '--gold-text', bg: '--band', need: 4.5, use: 'Premium on a hovered row' },
  { fg: '--ink-2', bg: '--band', need: 4.5, use: 'Secondary text in the status block' },
  { fg: '--ink', bg: '--band', need: 4.5, use: 'Text on a hovered row' },
  { fg: '--error-text', bg: '--error-soft', need: 4.5, use: 'Refund failed status block' },
]

function PairCard({ pair }: { pair: Pair }) {
  const ratio = contrastRatio(tokenValue(pair.fg), tokenValue(pair.bg))
  const passes = ratio >= pair.need
  return (
    <div className={styles.swatch}>
      <div
        className={styles.chip}
        style={{ background: `var(${pair.bg})`, color: `var(${pair.fg})` }}
      >
        {pair.use}
      </div>
      <div className={styles.swatchText}>
        <code>
          {pair.fg} on {pair.bg}
        </code>
        <span className={passes ? styles.pass : styles.fail}>
          {ratio.toFixed(2)}:1 {passes ? `✓ (needs ${pair.need})` : `✗ needs ${pair.need}`}
        </span>
      </div>
    </div>
  )
}

interface Shape {
  fg: string
  bg: string
  use: string
  /** Why 3:1 is not needed here (WCAG 2.1 1.4.11 covers parts needed to see or use a control). */
  exempt?: string
}

// Non-text contrast: each filled or outlined part against what it sits on needs 3:1, unless it is decoration or
// something inside it (text, an icon) already carries the meaning.
const SHAPES: Shape[] = [
  { fg: '--field', bg: '--page', use: 'Field border (where to type)' },
  { fg: '--field-focus', bg: '--page', use: 'Field border while typing' },
  { fg: '--ring', bg: '--page', use: 'Keyboard focus ring' },
  { fg: '--brand', bg: '--page', use: 'Indigo button, where-you-are stripes, tab underline' },
  { fg: '--ink', bg: '--page', use: 'Outline button, selected row, checkbox' },
  { fg: '--error-text', bg: '--page', use: 'Red outline button' },
  { fg: '--error-mark', bg: '--page', use: 'Field border with an error' },
  { fg: '--ink-2', bg: '--band', use: 'Icon in the no-photo box' },
  { fg: '--gold', bg: '--page', use: 'Gold count badge', exempt: 'the number in it carries it' },
  { fg: '--band', bg: '--page', use: 'Status block fill', exempt: 'its icon and words carry it' },
  {
    fg: '--line-strong',
    bg: '--band',
    use: 'No-photo box outline',
    exempt: 'the bed icon carries it',
  },
  { fg: '--row-line', bg: '--page', use: 'Lines between table rows', exempt: 'decoration' },
]

function ShapeCard({ shape }: { shape: Shape }) {
  const ratio = contrastRatio(tokenValue(shape.fg), tokenValue(shape.bg))
  const passes = ratio >= 3
  return (
    <div className={styles.swatch}>
      <div className={styles.chip} style={{ background: `var(${shape.bg})` }}>
        <span className={styles.shapeSample} style={{ background: `var(${shape.fg})` }} />
      </div>
      <div className={styles.swatchText}>
        <code>
          {shape.fg} on {shape.bg}
        </code>
        <span>{shape.use}</span>
        {shape.exempt ? (
          <span className={styles.exempt}>
            {ratio.toFixed(2)}:1, not needed: {shape.exempt}
          </span>
        ) : (
          <span className={passes ? styles.pass : styles.fail}>
            {ratio.toFixed(2)}:1 {passes ? '✓ (needs 3)' : '✗ needs 3'}
          </span>
        )}
      </div>
    </div>
  )
}

const TYPE_SAMPLES = [
  { token: 'type-h1 32/700', el: <h1>Bookings</h1> },
  { token: 'type-h2 22/700', el: <h2>Aiko Tanaka</h2> },
  { token: 'type-h3 18/600', el: <h3>Booking details</h3> },
  {
    token: 'type-body 15/500',
    el: <p>¥43,200 is held. Approve to receive it, or cancel to refund the guest.</p>,
  },
  { token: 'type-body-sm 14', el: <p className={styles.bodySm}>Osaka Namba, Deluxe twin ×2</p> },
  {
    token: 'Japanese and Korean data',
    el: <p className={styles.bodySm}>田中 愛子, 大阪難波, デラックスツイン / 김민준, 서울 강남</p>,
  },
  { token: 'type-caption 13', el: <p className={styles.caption}>3 nights, 2 adults</p> },
  {
    token: 'mono 13 (IDs)',
    el: <p className={styles.mono}>bkg-88990011-2233-4455-6677-8899aabbccdd</p>,
  },
]

const VARIANTS: { variant: ButtonVariant; label: string; use: string }[] = [
  { variant: 'accent', label: 'Approve booking', use: 'the one main action (indigo)' },
  { variant: 'primary', label: 'Save changes', use: 'add or save own data (ink)' },
  { variant: 'secondary', label: 'Keep booking', use: 'the other choice in a pair' },
  { variant: 'danger', label: 'Cancel booking', use: 'can’t be undone' },
  { variant: 'ghost', label: 'Cancel', use: 'Cancel in every form; small: Select all' },
  { variant: 'quiet', label: 'Edit branch', use: 'rare action, place to go' },
]

const STATUS_BLOCKS = [
  {
    tone: 'waiting',
    kind: 'waiting' as StatusKind,
    title: 'Waiting for your approval',
    detail: '¥43,200 is held. Approve to receive it, or cancel to refund the guest.',
  },
  {
    tone: 'done',
    kind: 'done' as StatusKind,
    title: 'Confirmed 12 Jan 2027',
    detail: '¥43,200 paid to you.',
  },
  {
    tone: 'ended',
    kind: 'cancelled' as StatusKind,
    title: 'Cancelled by the guest 10 Jan 2027',
    detail: '¥31,600 refunded to the guest.',
  },
  {
    tone: 'problem',
    kind: 'problem' as StatusKind,
    title: 'Cancelled by you 9 Jan 2027',
    detail: 'Refund of ¥75,600 failed: the card has expired.',
  },
] as const

type Tone = 'accent' | 'primary'

// Every notice, full-page message and empty state approved on 12 Dec (DESIGN.md §6.3); wording drafted there.
const NOTICES = [
  {
    id: 'W-01 renewal',
    picture: <CalendarPicture />,
    title: 'Partner network ends in 12 days',
    text: 'Your rooms leave partner booking sites when it ends.',
    action: 'Renew',
  },
  {
    id: 'W-01 first use',
    picture: <ChecklistPicture />,
    title: 'Get ready for your first booking',
    text: 'Choose your category, add a branch, then add its rooms.',
    action: 'Start',
  },
  {
    id: 'W-01 refund failed',
    picture: <BankCardPicture />,
    title: '1 refund failed',
    text: 'A guest hasn’t got their money back yet. Check the Cancelled tab.',
    action: 'Review',
  },
]

const PAGE_MESSAGES: {
  id: string
  picture: ReactNode
  title: string
  text: string
  button?: string
  tone: Tone
}[] = [
  {
    id: 'F-03 activation sent',
    picture: <MailPicture size={64} />,
    title: 'Check your email',
    text: 'We sent an activation link to reception@sakurastay.jp. It works for 24 hours.',
    tone: 'accent',
  },
  {
    id: 'F-04 activated',
    picture: <MailDonePicture size={64} />,
    title: 'Your account is ready',
    text: 'You can sign in now.',
    button: 'Sign in',
    tone: 'accent',
  },
  {
    id: 'F-04 / F-07 link invalid',
    picture: <BrokenLinkPicture size={64} />,
    title: 'This link doesn’t work any more',
    text: 'It may have expired or been used already. Ask for a new one.',
    button: 'Send a new link',
    tone: 'accent',
  },
  {
    id: 'F-05 complete profile',
    picture: <ProfileCardPicture size={64} />,
    title: 'Finish your profile',
    text: 'A few details are missing from your Google account: phone, country and company name.',
    button: 'Continue',
    tone: 'accent',
  },
  {
    id: 'F-06 reset link sent',
    picture: <KeyPicture size={64} />,
    title: 'Check your email',
    text: 'If reception@sakurastay.jp has an account, a link to set a new password is on its way.',
    tone: 'accent',
  },
  {
    id: 'W-11 payment done',
    picture: <ReceiptDonePicture size={64} />,
    title: 'Partner network is on',
    text: 'Paid $200.00. Your rooms show on partner booking sites until 12 Dec 2027.',
    button: 'Back to Partner network',
    tone: 'accent',
  },
  {
    id: 'W-11 payment cancelled',
    picture: <ReceiptCancelledPicture size={64} />,
    title: 'Payment cancelled',
    text: 'Nothing was charged. You can subscribe any time.',
    button: 'Back to Partner network',
    tone: 'primary',
  },
  {
    id: 'S-03 session expired',
    picture: <HourglassPicture size={64} />,
    title: 'You were signed out',
    text: 'For your security we sign you out after a while. Sign in again to carry on where you were.',
    button: 'Sign in',
    tone: 'accent',
  },
  {
    id: 'S-02 unavailable',
    picture: <ClosedSignPicture size={64} />,
    title: 'Back in a moment',
    text: 'Bookings can’t be reached right now. Your data is safe; try again in a few minutes.',
    button: 'Try again',
    tone: 'primary',
  },
  {
    id: 'S-01 not found',
    picture: <SignpostPicture size={64} />,
    title: 'Page not found',
    text: 'The link may be old or mistyped.',
    button: 'Go to bookings',
    tone: 'primary',
  },
]

const EMPTY_STATES: {
  id: string
  picture: ReactNode
  title: string
  text: string
  button?: string
}[] = [
  {
    id: 'W-01 Pending empty',
    picture: <BellPicture />,
    title: 'No booking requests waiting',
    text: 'New requests from guests show up here.',
  },
  {
    id: 'W-03 no branches',
    picture: <BuildingPicture />,
    title: 'Add your first branch',
    text: 'A branch is one property: its name, city and address.',
    button: 'Add branch',
  },
  {
    id: 'W-04 no rooms',
    picture: <BedPicture />,
    title: 'No rooms in this branch yet',
    text: 'Add a room type with its price and photos.',
    button: 'Add room',
  },
  {
    id: 'W-07 no packages',
    picture: <PriceTagPicture />,
    title: 'No discount packages',
    text: 'Offer Premium guests a lower price on chosen rooms.',
    button: 'New package',
  },
  {
    id: 'W-08 no ratings',
    picture: <StarPicture />,
    title: 'No ratings yet',
    text: 'Ratings appear after guests stay and rate you.',
  },
  {
    id: 'W-12 no results',
    picture: <MagnifierPicture />,
    title: 'No rooms match',
    text: 'Try another city or fewer filters.',
  },
  {
    id: 'W-06 archive empty',
    picture: <ArchiveBoxPicture />,
    title: 'The archive is empty',
    text: 'Rooms you archive are kept here, read-only.',
  },
]

/** Measures the first control inside it (button, field, icon) so the table shows real sizes, not intended ones. */
function Measured({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState('')
  useLayoutEffect(() => {
    const root = ref.current
    const el =
      root?.querySelector('input, select, textarea, button, a') ?? root?.querySelector('svg')
    if (!el) return
    const box = el.getBoundingClientRect()
    const isIcon = el.tagName === 'svg'
    const hasText = !isIcon && (el.textContent?.trim() || el.matches('input, select, textarea'))
    setSize(
      `${Math.round(box.height)}px tall` +
        (isIcon ? `, ${Math.round(box.width)}px wide` : '') +
        (hasText ? `, text ${getComputedStyle(el).fontSize}` : ''),
    )
  }, [])
  return (
    <>
      <div ref={ref} className={styles.sizeSample}>
        {children}
      </div>
      <code>{size}</code>
    </>
  )
}

const SIZE_ROWS: { part: string; rule: string; sample: ReactNode }[] = [
  {
    part: 'Button',
    rule: '48px, 15px / 600, 20px sides',
    sample: <Button variant="secondary">Save room</Button>,
  },
  {
    part: 'Button in a dialog',
    rule: '40px, 14px, 16px sides',
    sample: (
      <span
        className="dialog"
        style={{ display: 'inline-block', padding: 0, boxShadow: 'none', width: 'auto' }}
      >
        <span className="dialog__actions" style={{ margin: 0 }}>
          <Button variant="secondary">Keep room</Button>
        </span>
      </span>
    ),
  },
  {
    part: 'Small button',
    rule: '36px, 13px, 12px sides',
    sample: (
      <Button variant="secondary" size="small">
        Try again
      </Button>
    ),
  },
  {
    part: 'Quiet button',
    rule: '48px, underlined, 12px sides',
    sample: (
      <Button variant="quiet">
        <PencilIcon />
        Edit branch
      </Button>
    ),
  },
  { part: 'Round icon button', rule: '36px', sample: <IconButton label="Close" icon="close" /> },
  {
    part: 'Text field',
    rule: '48px, typed text 16px',
    sample: <TextField label="Room name" defaultValue="Deluxe twin" />,
  },
  {
    part: 'Select',
    rule: '48px',
    sample: (
      <SelectField label="Bed type" defaultValue="d">
        <option value="d">Double bed</option>
      </SelectField>
    ),
  },
  {
    part: 'Search box',
    rule: '48px, pill',
    sample: <SearchField label="Search" placeholder="Search" />,
  },
  {
    part: 'Text area',
    rule: 'at least 96px',
    sample: <TextAreaField label="Description" rows={3} />,
  },
  { part: 'Icon in a button', rule: '18px', sample: <PlusIcon /> },
  { part: 'Icon in facts', rule: '16px', sample: <PinIcon /> },
  { part: 'Picture on notices and empty states', rule: '48px', sample: <CalendarPicture /> },
  { part: 'Picture on full-page messages', rule: '64px', sample: <ReceiptDonePicture size={64} /> },
]

type DemoTab = 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'ARCHIVED'

// Every kind of button in the app, by what it does (consistency check, 13 Dec). Keep in step with DESIGN.md §8.2.
const BUTTON_JOBS: { job: string; look: string; sample: ReactNode; where: string }[] = [
  {
    job: 'The one main action',
    look: 'accent (indigo), max one in view',
    sample: <Button variant="accent">Approve booking</Button>,
    where: 'Approve booking, Subscribe / Renew for a year, Sign in',
  },
  {
    job: 'Add or save your data',
    look: 'primary (ink); "+" when it adds',
    sample: (
      <>
        <Button>
          <PlusIcon />
          Add room
        </Button>
        <Button>Save changes</Button>
      </>
    ),
    where:
      '+ Add branch, + Add room, + New package (header and empty state); Save, Save changes, Add …',
  },
  {
    job: 'The other choice',
    look: 'secondary (outline); Cancel in a form is ghost (underlined)',
    sample: (
      <>
        <Button variant="secondary">Keep booking</Button>
        <Button variant="ghost">Cancel</Button>
      </>
    ),
    where:
      'Keep … in questions, Continue with Google; Cancel in every form (room form, branch dialog, package form)',
  },
  {
    job: 'Can’t be undone',
    look: 'danger (red outline, fills red on hover)',
    sample: <Button variant="danger">Cancel booking</Button>,
    where: 'Cancel booking, End package, and the red confirm of every question below',
  },
  {
    job: 'Archive',
    look: 'ArchiveButton: box icon + word, no outline',
    sample: (
      <>
        <ArchiveButton>Archive</ArchiveButton>
        <ArchiveButton size="medium">Archive booking</ArchiveButton>
      </>
    ),
    where: 'Room list rows (small), booking panel (full size)',
  },
  {
    job: 'Rare action or place to go',
    look: 'quiet (underlined ink word + icon)',
    sample: (
      <>
        <Button variant="quiet">
          <PencilIcon />
          Edit branch
        </Button>
        <a className={buttonClassName('quiet')} href="#buttons-by-job">
          <ArchiveIcon />
          Archived rooms
        </a>
      </>
    ),
    where: 'Edit branch, Edit package, Archived rooms',
  },
  {
    job: 'Pick a file (Upload)',
    look: 'secondary, small, with the up-arrow (round 26 4B)',
    sample: (
      <Button variant="secondary" size="small">
        <UploadIcon />
        Upload logo
      </Button>
    ),
    where: 'Logo on Profile; the same arrow sits in the room photo drop area',
  },
  {
    job: 'Change or remove something in place',
    look: 'quiet, small, with pencil or cross',
    sample: (
      <>
        <Button variant="quiet" size="small">
          <PencilIcon />
          Change logo
        </Button>
        <Button variant="quiet" size="small">
          <RemoveIcon />
          Remove logo
        </Button>
      </>
    ),
    where: 'Logo, and "Change" inside a value box (password)',
  },
  {
    job: 'Inside a list or message',
    look: 'secondary, small (36px; 44px on touch)',
    sample: (
      <>
        <Button variant="secondary" size="small">
          Try again
        </Button>
        <Button variant="secondary" size="small">
          Clear search
        </Button>
        <Button variant="secondary" size="small">
          Load more
        </Button>
        <Button variant="secondary" size="small">
          Check again
        </Button>
      </>
    ),
    where: 'Error notes, no search results, end of long tables, payment being confirmed',
  },
  {
    job: 'Small text action',
    look: 'ghost, small (underlined ink)',
    sample: (
      <>
        <Button variant="ghost" size="small">
          Select all
        </Button>
        <Button variant="ghost" size="small">
          Clear
        </Button>
      </>
    ),
    where: 'Room picker in the package form (more than 8 rooms)',
  },
  {
    job: 'Round icon',
    look: 'no border, grey hover, needs a label',
    sample: (
      <>
        <IconButton label="Close" icon="close" />
        <CopyButton value="bkg-88990011" label="Copy booking ID" />
        <SearchField
          className={styles.jobSearch}
          label="Search"
          value="Tanaka"
          readOnly
          onClear={() => undefined}
        />
      </>
    ),
    where: 'Close (panels), Copy (email, booking ID), clear a search',
  },
  {
    job: 'Link inside a sentence',
    look: 'indigo, underlined, same weight as the text',
    sample: (
      <span>
        Choose rooms in <a href="#buttons-by-job">Branches and rooms</a>.
      </span>
    ),
    where: 'Archived rooms (after archiving), Sign in, Create an account, guest email',
  },
  {
    job: 'Link that is the action',
    look: 'indigo, semi-bold, underlined',
    sample: (
      <>
        <a href="#buttons-by-job" className={styles.jobAction}>
          Renew
        </a>
        <a href="#buttons-by-job" className={styles.jobAction}>
          Receipt
          <ExternalIcon />
        </a>
      </>
    ),
    where: 'Renew (notice), Receipt (opens a new tab), "2 bookings wait for approval", breadcrumbs',
  },
  {
    job: 'Go to another page',
    look: 'PageLink: indigo, semi-bold, underlined words + chevron (round 26 5A)',
    sample: <PageLink to="#buttons-by-job">Manage Partner network</PageLink>,
    where:
      'Manage / See Partner network (Profile, room form), Branches and rooms (Partner network)',
  },
  {
    job: 'Name in a row',
    look: 'ink, semi-bold, underlined on hover; the row opens it',
    sample: (
      <a href="#buttons-by-job" className={styles.jobName}>
        Deluxe twin
      </a>
    ),
    where: 'Guest (bookings), room (branch), package (discounts), branch tile name',
  },
]

const QUESTIONS = [
  {
    title: 'Discard your changes?',
    text: 'The new room is not added. / Deluxe twin stays as it was before you started editing.',
    keep: 'Keep editing',
    go: 'Discard changes',
    where: 'Leaving the room form, Cancel or Esc in the branch dialog, closing the package form',
  },
  {
    title: 'Archive Deluxe twin?',
    text: 'Names the room or the guest; says what happens.',
    keep: 'Keep room',
    go: 'Archive room',
    where: 'Room list; booking panel ("Archive booking", "Keep booking")',
  },
  {
    title: 'Cancel booking?',
    text: 'The rooms are freed and the guest gets a full refund. This can’t be undone.',
    keep: 'Keep booking',
    go: 'Cancel booking',
    where: 'Booking panel',
  },
  {
    title: 'End “Winter 10%”?',
    text: 'Names the rooms that go back to their normal price.',
    keep: 'Keep package',
    go: 'End package',
    where: 'Package panel',
  },
]

const STATUS_MARKS: { kind: StatusKind; meaning: string; word: string; where: string }[] = [
  {
    kind: 'done',
    meaning: 'done or running',
    word: 'Active',
    where: 'Confirmed booking, active package, paid',
  },
  {
    kind: 'waiting',
    meaning: 'needs you / ends soon',
    word: 'Active, ends in 13 days',
    where: 'Pending booking, Partner network in its last 30 days',
  },
  {
    kind: 'clock',
    meaning: 'being confirmed',
    word: 'Being confirmed',
    where: 'Payment the provider has not confirmed yet',
  },
  { kind: 'cancelled', meaning: 'cancelled', word: 'Cancelled', where: 'Cancelled booking' },
  {
    kind: 'ended',
    meaning: 'no longer running',
    word: 'Ended',
    where: 'Ended package, ended subscription, refunded payment',
  },
  {
    kind: 'none',
    meaning: 'never started',
    word: 'Not subscribed',
    where: 'Partner network never bought',
  },
  {
    kind: 'problem',
    meaning: 'went wrong',
    word: 'Refund failed',
    where: 'Failed refund or payment',
  },
]

const ICONS: { name: string; icon: ReactNode; where: string }[] = [
  { name: 'bookings', icon: <NavIcon name="bookings" />, where: 'Tab' },
  { name: 'rooms', icon: <NavIcon name="rooms" />, where: 'Tab' },
  { name: 'search', icon: <NavIcon name="search" />, where: 'Tab' },
  { name: 'discounts', icon: <NavIcon name="discounts" />, where: 'Tab' },
  { name: 'ratings', icon: <NavIcon name="ratings" />, where: 'Tab' },
  { name: 'profile', icon: <NavIcon name="profile" size={20} />, where: 'Account menu' },
  { name: 'partner', icon: <NavIcon name="partner" size={20} />, where: 'Account menu' },
  { name: 'signOut', icon: <NavIcon name="signOut" size={20} />, where: 'Account menu' },
  { name: 'Plus', icon: <PlusIcon />, where: 'Add / New buttons' },
  { name: 'Pencil', icon: <PencilIcon />, where: 'Edit branch, Edit package' },
  { name: 'Archive', icon: <ArchiveIcon />, where: 'Archive, Archived rooms' },
  { name: 'Pin', icon: <PinIcon />, where: 'Address fact' },
  { name: 'Coin', icon: <CoinIcon />, where: 'Currency fact' },
  { name: 'Globe', icon: <GlobeIcon />, where: 'Partner sites fact' },
  { name: 'Check', icon: <CheckIcon />, where: 'What you get list' },
  { name: 'External', icon: <ExternalIcon />, where: 'Receipt (new tab)' },
]

/** The search box as it behaves: type, and a grey ✕ clears it. */
function SearchDemo() {
  const [value, setValue] = useState('')
  return (
    <SearchField
      label="Search bookings"
      placeholder="Search guest name or booking ID"
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onClear={() => setValue('')}
    />
  )
}

export function TokenSheetPage() {
  const [tab, setTab] = useState<DemoTab>('PENDING')

  return (
    <div className={styles.page}>
      <div className={styles.bar}>
        <BrandLockup />
        <span className={styles.navDemo}>
          <span className={styles.navActive}>Bookings</span>
          <span className={styles.count}>4</span>
          <span className={styles.navOther}>Branches and rooms</span>
        </span>
        <span className={styles.avatar} aria-hidden="true">
          SS
        </span>
      </div>

      <main className={styles.main}>
        <header>
          <h1>Token sheet</h1>
          <p className={styles.intro}>
            Every design token and shared component in one place. Colours and contrast ratios are
            read from the live CSS, so this page shows what the app really uses. Development only.
            Rules: DESIGN.md §2 (colour), §5 (shape), §8 (components).
          </p>
        </header>

        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Logo</h2>
            <span>
              Noren on a gold rod + &quot;roomscanner&quot;; &quot;Providers&quot; hangs under the
              name and takes no layout space.
            </span>
          </div>
          <div className={styles.logoRow}>
            <BrandLockup />
            <BrandLockup size="large" />
            <NorenMark size={32} label="RoomScanner" />
            <NorenMark size={16} label="RoomScanner" />
          </div>

          <h3>Versions</h3>
          <div className={styles.logoVersions}>
            <figure>
              <div className={styles.logoTile}>
                <BrandLockup />
              </div>
              <figcaption>Colour, on white (default)</figcaption>
            </figure>
            <figure>
              <div className={styles.logoTile}>
                <BrandLockup tone="mono" />
              </div>
              <figcaption>One colour, ink (print, stamps)</figcaption>
            </figure>
            <figure>
              <div className={`${styles.logoTile} ${styles.logoDark}`}>
                <BrandLockup tone="reversed" />
              </div>
              <figcaption>Reversed, on dark (slides, video)</figcaption>
            </figure>
          </div>

          <h3>Clear space and minimum size</h3>
          <div className={styles.logoVersions}>
            <figure>
              <div className={styles.clearSpace}>
                <BrandLockup />
              </div>
              <figcaption>
                Keep a free margin of at least the mark&apos;s height (19px at bar size) on every
                side; &quot;Providers&quot; counts as part of the logo.
              </figcaption>
            </figure>
            <figure>
              <div className={styles.logoTile}>
                <span className={styles.minLockup}>
                  <BrandLockup />
                </span>
              </div>
              <figcaption>
                Smallest lockup: name 20px (about 150px wide). Below that, or under 420px screens,
                drop &quot;Providers&quot;.
              </figcaption>
            </figure>
            <figure>
              <div className={`${styles.logoTile} ${styles.favicons}`}>
                <NorenMark size={12} label="RoomScanner, 16px" />
                <NorenMark size={24} label="RoomScanner, 32px" />
                <NorenMark size={48} label="RoomScanner, 64px" />
              </div>
              <figcaption>
                Mark alone: never under 16px wide (favicon). Shown at 16, 32 and 64px.
              </figcaption>
            </figure>
          </div>
          <p className={styles.logoDont}>
            Don&apos;t: recolour the curtain or rod, put the colour version on a dark or busy photo,
            stretch, tilt, add shadows or outlines, redraw the lettering, or move
            &quot;Providers&quot;.
          </p>
        </section>

        <section id="colours" className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Colours</h2>
            <span>White pages, indigo and gold brand. Ratios checked against WCAG 2.1 AA.</span>
          </div>
          {SWATCH_GROUPS.map((group) => (
            <div key={group.title} className={styles.section}>
              <h3>{group.title}</h3>
              <div className={styles.swatches}>
                {group.swatches.map((s) => (
                  <SwatchCard key={s.token} swatch={s} />
                ))}
              </div>
            </div>
          ))}
          <div className={styles.section}>
            <h3>Text pairs in use</h3>
            <div className={styles.swatches}>
              {PAIRS.map((pair) => (
                <PairCard key={`${pair.fg}-${pair.bg}`} pair={pair} />
              ))}
            </div>
          </div>
          <div className={styles.section}>
            <h3>Shapes against what they sit on (WCAG 1.4.11, needs 3:1)</h3>
            <div className={styles.swatches}>
              {SHAPES.map((shape) => (
                <ShapeCard key={`${shape.fg}-${shape.bg}-${shape.use}`} shape={shape} />
              ))}
            </div>
          </div>
        </section>

        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Shape and depth</h2>
            <span>Soft shadows for objects on the page; no boxes around form sections.</span>
          </div>
          <div className={styles.shapes}>
            <div className={`${styles.shape} ${styles.shadowCard}`}>
              <code>--shadow-card</code>
              <span>panel, notices, sign-in card, phone list cards; radius 16</span>
            </div>
            <div className={`${styles.shape} ${styles.shadowBar}`}>
              <code>--shadow-bar</code>
              <span>under the white top bar, its only separation</span>
            </div>
            <div className={`${styles.shape} ${styles.shadowFloat}`}>
              <code>--shadow-float</code>
              <span>dialogs, menus, slide-over panel, bottom sheet</span>
            </div>
          </div>
          <div className={styles.row}>
            <span className={`${styles.radius} ${styles.r8}`}>--radius-sm 8</span>
            <span className={`${styles.radius} ${styles.r12}`}>--radius 12</span>
            <span className={`${styles.radius} ${styles.r16}`}>--radius-lg 16</span>
            <span className={`${styles.radius} ${styles.rPill}`}>--radius-pill</span>
          </div>
        </section>

        <section id="type" className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Type</h2>
            <span>
              Plus Jakarta Sans for everything; Noto Sans JP / KR for Japanese and Korean names; IBM
              Plex Mono for booking IDs
            </span>
          </div>
          {TYPE_SAMPLES.map((t) => (
            <div key={t.token} className={styles.typeRow}>
              <code>{t.token}</code>
              {t.el}
            </div>
          ))}
        </section>

        <section id="buttons" className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Buttons</h2>
            <span>
              Working screens: indigo only for the one main action in view. Full-page messages: by
              tone (below). Tab to see the focus ring.
            </span>
          </div>
          <div className={styles.section}>
            {VARIANTS.map((v) => (
              <div key={v.variant} className={styles.row}>
                <span className={styles.stateLabel}>
                  <code>{v.variant}</code> {v.use}
                </span>
                <Button variant={v.variant}>{v.label}</Button>
                <Button variant={v.variant} disabled>
                  {v.label}
                </Button>
                <Button variant={v.variant} busy>
                  {v.label}
                </Button>
              </div>
            ))}
            <div className={styles.row}>
              <span className={styles.stateLabel}>With icons (18px, 8px gap)</span>
              <Button>
                <PlusIcon />
                Add branch
              </Button>
              <Button variant="quiet">
                <PencilIcon />
                Edit branch
              </Button>
              <a className={buttonClassName('quiet')} href="#buttons">
                <ArchiveIcon />
                Archived rooms
              </a>
              <ArchiveButton>Archive</ArchiveButton>
            </div>
            <div className={styles.row}>
              <span className={styles.stateLabel}>Sizes (44px on touch screens)</span>
              <Button variant="secondary">Normal 48</Button>
              <span
                className="dialog"
                style={{ display: 'inline-block', padding: 0, boxShadow: 'none', width: 'auto' }}
              >
                <span className="dialog__actions" style={{ margin: 0 }}>
                  <Button variant="secondary">Dialog 40</Button>
                </span>
              </span>
              <Button variant="secondary" size="small">
                Small 36
              </Button>
              <IconButton label="Close (36)" icon="close" />
            </div>
            <div className={styles.row}>
              <span className={styles.stateLabel}>Icon buttons</span>
              <IconButton label="Close" icon="close" />
              <CopyButton value="bkg-88990011" label="Copy booking ID" />
              <a href="#buttons">A text link</a>
            </div>
          </div>
        </section>

        <section id="buttons-by-job" className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Buttons by job</h2>
            <span>
              One look per job, the same on every screen (consistency check 13 Dec). Hover any of
              them: borderless buttons share one grey fill (--hover-fill); tabs and menu rows show a
              grey stripe; table rows use the lighter --band.
            </span>
          </div>
          <div className={styles.jobs}>
            {BUTTON_JOBS.map((j) => (
              <div key={j.job} className={styles.job}>
                <div>
                  <b>{j.job}</b>
                  <span className={styles.jobLook}>{j.look}</span>
                </div>
                <div className={styles.jobSample}>{j.sample}</div>
                <span className={styles.jobWhere}>{j.where}</span>
              </div>
            ))}
          </div>
          <div className={styles.sectionHead}>
            <h2>Before something is lost</h2>
            <span>
              Every question names the thing and the result; the red button repeats the verb.
            </span>
          </div>
          <div className={styles.jobs}>
            {QUESTIONS.map((q) => (
              <div key={q.title} className={styles.job}>
                <div>
                  <b>{q.title}</b>
                  <span className={styles.jobLook}>{q.text}</span>
                </div>
                <div className={styles.jobSample}>
                  <Button variant="secondary">{q.keep}</Button>
                  <Button variant="danger">{q.go}</Button>
                </div>
                <span className={styles.jobWhere}>{q.where}</span>
              </div>
            ))}
          </div>
        </section>

        <section id="sizes" className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Control sizes</h2>
            <span>
              DESIGN.md §8.1. The right column is measured on this page. On touch screens small,
              dialog and round icon buttons grow to 44px.
            </span>
          </div>
          <div className={styles.sizeTable}>
            {SIZE_ROWS.map((row) => (
              <div key={row.part} className={styles.sizeRow}>
                <span className={styles.stateLabel}>
                  <b>{row.part}</b> {row.rule}
                </span>
                <Measured>{row.sample}</Measured>
              </div>
            ))}
          </div>
        </section>

        <section id="fields" className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Fields</h2>
            <span>
              48px, typed text 16px, label 14/600, hint and error 13px. Click a field: one 2px
              indigo border. Errors: red border and words saying how to fix it, no symbol.
            </span>
          </div>
          <p className={styles.caption}>Fields marked * are required.</p>
          <div className={styles.grid3}>
            <TextField label="Room name" defaultValue="Deluxe twin" counter={100} required />
            <TextField label="Branch name" placeholder="e.g. Osaka Namba" required />
            <TextField
              label="Email"
              defaultValue="reception@"
              error="Enter an email like name@example.com"
              required
            />
            <TextField
              label="Email"
              defaultValue="reception@sakurastay.jp"
              hint="Signed in with Google, so the email can’t be changed here."
              disabled
            />
            <SelectField label="Country" defaultValue="JP" required>
              <option value="JP">Japan (prices in JPY)</option>
              <option value="KR">South Korea (prices in KRW)</option>
            </SelectField>
            <TextField
              label="Price per night"
              prefix="¥"
              defaultValue="16,000"
              inputMode="numeric"
              required
            />
            <TextField
              label="Discount"
              suffix="%"
              defaultValue="10"
              inputMode="numeric"
              hint="Deluxe twin: ¥16,000 → ¥14,400 a night for Premium customers."
              required
            />
            <SearchDemo />
            <TextAreaField
              label="Description (optional)"
              defaultValue="Quiet room on a high floor."
            />
            <label className={styles.check}>
              <input type="checkbox" defaultChecked /> Show this room on partner booking sites
            </label>
          </div>
        </section>

        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Page parts</h2>
            <span>
              Breadcrumb (indigo, &quot;/&quot; after each), title, facts with 16px icons; empty
              states with a picture.
            </span>
          </div>
          <div className={styles.pageDemo}>
            <Breadcrumbs items={[{ label: 'Branches and rooms', to: '/dev/tokens' }]} />
            <h1>Osaka Namba</h1>
            <FactList
              facts={[
                { icon: <PinIcon />, text: '2-14-7 Namba, Chuo-ku, Osaka, Japan' },
                { icon: <CoinIcon />, text: 'Prices in JPY' },
                { icon: <GlobeIcon />, text: '3 of 4 rooms shared on partner sites' },
              ]}
            />
            <LoadingText>Loading branch…</LoadingText>
          </div>
        </section>

        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Status tabs and where you are</h2>
            <span>
              Indigo word and underline on the tab you are on, a grey underline on hover (try it); a
              gold count only on Pending. The top-bar tabs work the same way, and the phone and
              account menus use a stripe on the left; Sign out (an action) hovers with a grey fill
              and its arrow steps out.
            </span>
          </div>
          <Tabs<DemoTab>
            label="Booking status"
            panelId="demo-panel"
            value={tab}
            onChange={setTab}
            items={[
              { id: 'PENDING', label: 'Pending', count: 4 },
              { id: 'CONFIRMED', label: 'Confirmed' },
              { id: 'CANCELLED', label: 'Cancelled' },
              { id: 'ARCHIVED', label: 'Archived' },
            ]}
          />
          <div id="demo-panel" role="tabpanel" className={styles.caption}>
            Showing: {tab.toLowerCase()}
          </div>
        </section>

        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Notices and messages</h2>
            <span>
              Every notice under the top bar has a 48px picture; in-page messages are white with a
              coloured icon.
            </span>
          </div>
          <div className={styles.noticeGrid}>
            {NOTICES.map((n) => (
              <div key={n.id} className={styles.sample}>
                <span className={styles.sampleId}>{n.id}</span>
                <NoticeCard
                  picture={n.picture}
                  title={n.title}
                  action={<a href="#notices">{n.action}</a>}
                >
                  {n.text}
                </NoticeCard>
              </div>
            ))}
          </div>
          <Alert tone="info">Asking the Customer Portal for your latest ratings…</Alert>
          <Alert
            tone="error"
            action={
              <Button size="small" variant="secondary">
                Try again
              </Button>
            }
          >
            Couldn&apos;t load bookings.
          </Alert>
          <div className={styles.row}>
            <Button>Save changes</Button>
            <InlineNote>Saved just now</InlineNote>
          </div>
        </section>

        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Full-page messages</h2>
            <span>
              One button, coloured by tone: good news or a next step is indigo; something went wrong
              or nothing happened is black.
            </span>
          </div>
          <div className={styles.messages}>
            {PAGE_MESSAGES.map((m) => (
              <div key={m.id} className={styles.sample}>
                <span className={styles.sampleId}>{m.id}</span>
                <PageMessage
                  picture={m.picture}
                  title={m.title}
                  action={m.button ? <Button variant={m.tone}>{m.button}</Button> : undefined}
                >
                  {m.text}
                </PageMessage>
              </div>
            ))}
          </div>
          <div className={styles.sectionHead}>
            <h2>Empty states</h2>
            <span>
              Where a list would be: picture, one line, and the action that fills it (ink).
            </span>
          </div>
          <div className={styles.messages}>
            {EMPTY_STATES.map((e) => (
              <div key={e.id} className={styles.sample}>
                <span className={styles.sampleId}>{e.id}</span>
                <EmptyState
                  picture={e.picture}
                  title={e.title}
                  action={
                    e.button ? (
                      <Button>
                        <PlusIcon />
                        {e.button}
                      </Button>
                    ) : undefined
                  }
                >
                  {e.text}
                </EmptyState>
              </div>
            ))}
          </div>
        </section>

        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Booking status block</h2>
            <span>One block per booking: icon, title, one sentence with the money.</span>
          </div>
          <div className={styles.statusGrid}>
            {STATUS_BLOCKS.map((s) => (
              <div key={s.tone} className={`${styles.statusBlock} ${styles[s.tone]}`}>
                <StatusMark kind={s.kind} size={28} />
                <span>
                  <b>{s.title}</b>
                  <span className={styles.statusDetail}>{s.detail}</span>
                </span>
              </div>
            ))}
          </div>
        </section>

        <section id="status-marks" className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Status marks</h2>
            <span>
              One shared StatusMark for every status, always beside a word: 16px in tables, 24px in
              a card title, 28px in the booking status block.
            </span>
          </div>
          <div className={styles.jobs}>
            {STATUS_MARKS.map((m) => (
              <div key={m.kind} className={styles.job}>
                <div>
                  <b>
                    <code>{m.kind}</code>: {m.meaning}
                  </b>
                </div>
                <div className={styles.jobSample}>
                  <StatusMark kind={m.kind} />
                  <StatusMark kind={m.kind} size={24} />
                  <StatusMark kind={m.kind} size={28} />
                  <span>{m.word}</span>
                </div>
                <span className={styles.jobWhere}>{m.where}</span>
              </div>
            ))}
          </div>
        </section>

        <section id="icons" className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Icons</h2>
            <span>
              Our own line icons only (stroke 1.6–1.8, round ends). Sizes: 22 tabs, 20 account menu,
              18 in buttons, 16 in facts and lists, 14 for the new-tab arrow.
            </span>
          </div>
          <div className={styles.iconGrid}>
            {ICONS.map((i) => (
              <div key={i.name} className={styles.iconCell}>
                {i.icon}
                <span>{i.name}</span>
                <span className={styles.jobWhere}>{i.where}</span>
              </div>
            ))}
          </div>
        </section>

        <section id="module-parts" className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Discount and Partner network parts</h2>
            <span>
              Discount tile (gold while active, outlined once ended, round 23 A); status word; plan
              card status; year bar (round 24 C, gold in the last 30 days).
            </span>
          </div>
          <div className={styles.row}>
            <DiscountTile percentage={10} status="ACTIVE" />
            <DiscountTile percentage={5} status="ENDED" />
            <DiscountTile percentage={10} status="ACTIVE" large />
            <StatusWord status="ACTIVE" />
            <StatusWord status="ENDED" endedAt="2026-05-07T09:00:00Z" />
          </div>
          <div className={styles.grid3}>
            <div className={styles.planDemo}>
              <PlanStatus kind="done">Active</PlanStatus>
              <YearBar used={165} total={365} ending={false} />
              <span className={styles.jobWhere}>165 of 365 days used, 201 days left</span>
            </div>
            <div className={styles.planDemo}>
              <PlanStatus kind="waiting">Active, ends in 13 days</PlanStatus>
              <YearBar used={353} total={365} ending />
              <span className={styles.jobWhere}>353 of 365 days used, 13 days left</span>
            </div>
            <div className={styles.planDemo}>
              <PlanStatus kind="ended">Ended 23 Nov 2026</PlanStatus>
              <PlanStatus kind="none">Not subscribed</PlanStatus>
              <PlanStatus kind="clock">Confirming your payment</PlanStatus>
            </div>
          </div>
          <div className={styles.row}>
            <PaymentStatusWord status="PAID" />
            <PaymentStatusWord status="PENDING" />
            <PaymentStatusWord status="FAILED" />
            <PaymentStatusWord status="REFUNDED" />
          </div>
        </section>

        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Profile parts</h2>
            <span>
              W-09: logo field (the ImageUploader hook with one image; initials until there is a
              logo), value box (password, a Google account's email), password rules ticked while
              typing (D-08, later sign-up).
            </span>
          </div>
          <div className={styles.grid3}>
            <LogoField logoUrl={null} companyName="Sakura Stay Co." onChange={() => {}} />
            <LogoField logoUrl={room1} companyName="Sakura Stay Co." onChange={() => {}} />
            <ValueBox
              label="Password"
              secret
              hint="Value box: shown, not typed into here; always eight dots."
              action={
                <Button variant="quiet" size="small">
                  <PencilIcon />
                  Change
                </Button>
              }
            />
          </div>
          <div className={styles.grid3}>
            <PasswordRules password="" />
            <PasswordRules password="Sakura2027" />
            <PasswordRules password="Sakura#2027" />
          </div>
        </section>

        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Table</h2>
            <span>
              Row lines; hover grey; selected row an ink frame (not indigo, on purpose). Room cover
              photo beside the room; with none, an outlined box with a bed icon.
            </span>
          </div>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Guest</th>
                <th>Branch</th>
                <th>Room</th>
                <th>Dates</th>
                <th className={styles.num}>Total</th>
              </tr>
            </thead>
            <tbody>
              <tr className={styles.selected}>
                <td>
                  <span className={styles.guest}>
                    <span className={styles.initials}>AT</span>
                    <span>
                      <b>Aiko Tanaka</b>
                      <span className={styles.premium}>Premium</span>
                    </span>
                  </span>
                </td>
                <td>Osaka Namba</td>
                <td>
                  <span className={styles.room}>
                    <RoomThumb url={room1} />
                    Deluxe twin
                  </span>
                </td>
                <td>12 – 15 Jan 2027</td>
                <td className={styles.num}>¥43,200</td>
              </tr>
              <tr className={styles.hover}>
                <td>
                  <span className={styles.guest}>
                    <span className={styles.initials}>佐</span>
                    <b>佐藤 春樹 (hover)</b>
                  </span>
                </td>
                <td>Kyoto Gion</td>
                <td>
                  <span className={styles.room}>
                    <RoomThumb url={room2} />
                    和室
                  </span>
                </td>
                <td>2 – 4 Feb 2027</td>
                <td className={styles.num}>¥31,600</td>
              </tr>
              <tr>
                <td>
                  <span className={styles.guest}>
                    <span className={styles.initials}>KM</span>
                    <b>Kim Min-jun</b>
                  </span>
                </td>
                <td>Seoul Gangnam</td>
                <td>
                  <span className={styles.room}>
                    <RoomThumb url={null} />
                    Standard double ×2 (no photo)
                  </span>
                </td>
                <td>18 – 20 Jan 2027</td>
                <td className={styles.num}>₩412,000</td>
              </tr>
            </tbody>
          </table>
        </section>

        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Dialog</h2>
            <span>Floats above the page with --shadow-float; the confirm repeats the verb.</span>
          </div>
          <div className={styles.dialogStage}>
            <div className={`dialog ${styles.dialog}`} role="presentation">
              <h2>Approve booking for Aiko Tanaka?</h2>
              <p>Deluxe twin, 12 – 15 Jan 2027. The held ¥43,200 is paid to you.</p>
              <div className={`dialog__actions ${styles.dialogActions}`}>
                <Button variant="secondary">Not now</Button>
                <Button variant="accent">Approve booking</Button>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  )
}

export default TokenSheetPage

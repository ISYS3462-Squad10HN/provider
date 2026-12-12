import { useState } from 'react'
import {
  Alert,
  BrandLockup,
  Button,
  CalendarPicture,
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
  { fg: '--brand', bg: '--page', use: 'Indigo button, menu stripe, tab underline' },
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
    token: 'type-body 15/400',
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
  { variant: 'primary', label: 'Save room', use: 'saving own data (ink)' },
  { variant: 'secondary', label: 'Not now', use: 'the other choice in a pair' },
  { variant: 'danger', label: 'Cancel booking', use: 'undoes money or removes' },
  { variant: 'ghost', label: 'Cancel', use: 'minor actions' },
]

const STATUS_BLOCKS = [
  {
    tone: 'waiting',
    path: 'M12 7v5l3 2',
    title: 'Waiting for your approval',
    detail: '¥43,200 is held. Approve to receive it, or cancel to refund the guest.',
  },
  {
    tone: 'done',
    path: 'm7.5 12.5 3 3 6-6.5',
    title: 'Confirmed 12 Jan 2027',
    detail: '¥43,200 paid to you.',
  },
  {
    tone: 'ended',
    path: 'M8.5 8.5l7 7M15.5 8.5l-7 7',
    title: 'Cancelled by the guest 10 Jan 2027',
    detail: '¥31,600 refunded to the guest.',
  },
  {
    tone: 'problem',
    path: 'M12 7.5v5.5M12 16.5v.01',
    title: 'Cancelled by you 9 Jan 2027',
    detail: 'Refund of ¥75,600 failed: the card has expired.',
  },
] as const

type DemoTab = 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'ARCHIVED'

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
              Plus Jakarta Sans for everything; Noto Sans JP / KR for data; IBM Plex Mono IDs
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
              <span className={styles.stateLabel}>Icon buttons</span>
              <IconButton label="Close" icon="close" />
              <CopyButton value="bkg-88990011" label="Copy booking ID" />
              <a href="#buttons">A text link</a>
            </div>
          </div>
        </section>

        <section id="fields" className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Fields</h2>
            <span>48px controls. Errors show a symbol and words, not colour alone.</span>
          </div>
          <div className={styles.grid3}>
            <TextField label="Room name" defaultValue="Deluxe twin" />
            <TextField
              label="Email"
              defaultValue="reception@"
              error="Enter an email like name@example.com"
            />
            <TextField label="Country of residence" defaultValue="Japan" disabled />
            <SelectField label="Bed type" defaultValue="single">
              <option value="single">Single beds</option>
              <option value="double">Double bed</option>
            </SelectField>
            <SearchField label="Search bookings" placeholder="Search guest name or booking ID" />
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
            <h2>Status tabs</h2>
            <span>Ink text, indigo underline; a gold count only on Pending.</span>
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
            <span>Notices carry a small picture; messages are white with a coloured icon.</span>
          </div>
          <div className={styles.row}>
            <NoticeCard
              tone="warning"
              picture={<CalendarPicture />}
              title="Partner network ends in 12 days"
              action={<a href="#notices">Renew</a>}
            >
              Your rooms leave partner booking sites when it ends.
            </NoticeCard>
            <NoticeCard title="Add your first branch" action={<a href="#notices">Add branch</a>}>
              Guests can book once a branch has rooms.
            </NoticeCard>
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
            <div className={styles.message}>
              <b>Partner network is on</b>
              <span>Paid $200.00. Your rooms show on partner booking sites until 12 Dec 2027.</span>
              <Button variant="accent">Back to Partner network</Button>
            </div>
            <div className={styles.message}>
              <b>Payment cancelled</b>
              <span>Nothing was charged. You can subscribe any time.</span>
              <Button variant="primary">Back to Partner network</Button>
            </div>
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
                <svg className={styles.statusIcon} viewBox="0 0 24 24" width="24" height="24">
                  <circle cx="12" cy="12" r="11" />
                  <path d={s.path} />
                </svg>
                <span>
                  <b>{s.title}</b>
                  <span className={styles.statusDetail}>{s.detail}</span>
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Table</h2>
            <span>
              Row lines; hover grey; selected row an ink frame (not indigo, on purpose). Room cover
              photo beside the room; a grey box when there is none.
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
                    <img className={styles.photo} src={room1} alt="" />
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
                    <img className={styles.photo} src={room2} alt="" />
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
                    <span className={styles.photo} aria-hidden="true" />
                    Standard double ×2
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
            <div className={styles.dialog} role="presentation">
              <h2>Approve booking for Aiko Tanaka?</h2>
              <p>Deluxe twin, 12 – 15 Jan 2027. The held ¥43,200 is paid to you.</p>
              <div className={styles.dialogActions}>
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

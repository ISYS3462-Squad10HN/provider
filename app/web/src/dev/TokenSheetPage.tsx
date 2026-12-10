import {
  Alert,
  BrandLockup,
  Button,
  Card,
  InlineNote,
  Lattice,
  Seal,
  StatusPill,
  TextField,
  type ButtonVariant,
} from '@/shared/ui'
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
    title: 'Page, cards and text',
    swatches: [
      { token: '--hanji', textOnChip: '--sumi' },
      { token: '--card', textOnChip: '--sumi' },
      { token: '--muted', textOnChip: '--sumi' },
      { token: '--sumi', on: '--hanji', need: 4.5, textOnChip: '--card' },
      { token: '--sumi-2', on: '--card', need: 4.5, textOnChip: '--card' },
      { token: '--border', textOnChip: '--sumi' },
      { token: '--input', on: '--card', need: 3, textOnChip: '--card' },
    ],
  },
  {
    title: 'Sidebar',
    swatches: [
      { token: '--side-bg', textOnChip: '--side-fg' },
      { token: '--side-fg', on: '--side-bg', need: 4.5, textOnChip: '--side-bg' },
      { token: '--side-muted', on: '--side-bg', need: 4.5, textOnChip: '--side-bg' },
      { token: '--side-on-bg', textOnChip: '--side-on-fg' },
    ],
  },
  {
    title: 'Persimmon (the one accent)',
    swatches: [
      { token: '--persimmon', textOnChip: '--persimmon-fg' },
      { token: '--seal', textOnChip: '--persimmon-paper' },
      { token: '--persimmon-hover', textOnChip: '--persimmon-fg' },
      { token: '--persimmon-text', on: '--card', need: 4.5, textOnChip: '--card' },
      { token: '--persimmon-soft', textOnChip: '--sumi' },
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
  const values = { hex, ratio, chipText: swatch.textOnChip ? tokenValue(swatch.textOnChip) : '' }

  const passes = values?.ratio === undefined || values.ratio >= (swatch.need ?? 0)
  return (
    <div className={styles.swatch}>
      <div
        className={styles.chip}
        style={{ background: `var(${swatch.token})`, color: values?.chipText }}
      >
        Aa
      </div>
      <div className={styles.swatchText}>
        <code>{swatch.token}</code>
        <span>{values?.hex}</span>
        {values?.ratio !== undefined ? (
          <span className={passes ? styles.pass : styles.fail}>
            {values.ratio.toFixed(2)}:1 on {swatch.on}{' '}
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
  /** A pair shown on purpose because it fails: it must never be used. */
  never?: boolean
}

const PAIRS: Pair[] = [
  { fg: '--persimmon-fg', bg: '--persimmon', need: 4.5, use: 'Label on the persimmon button' },
  { fg: '--card', bg: '--persimmon', need: 4.5, use: 'White on persimmon', never: true },
  { fg: '--persimmon-paper', bg: '--seal', need: 3, use: 'Seal letters (large, logo)' },
  { fg: '--side-on-fg', bg: '--side-on-bg', need: 4.5, use: 'Selected item in the sidebar' },
  { fg: '--sumi', bg: '--muted', need: 4.5, use: 'Text on a hovered row' },
  { fg: '--card', bg: '--info-mark', need: 3, use: 'Icon on a message (info)' },
  { fg: '--card', bg: '--warning-mark', need: 3, use: 'Icon on a message (warning)' },
  { fg: '--sumi-2', bg: '--muted', need: 4.5, use: 'Table header text' },
  { fg: '--neutral-text', bg: '--card', need: 4.5, use: 'Ended statuses: Refunded, Cancelled' },
  { fg: '--neutral-mark', bg: '--card', need: 3, use: 'Dot on ended statuses' },
]

function PairCard({ pair }: { pair: Pair }) {
  const ratio = contrastRatio(tokenValue(pair.fg), tokenValue(pair.bg))
  const passes = ratio >= pair.need
  const ok = pair.never ? !passes : passes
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
        <span className={ok ? styles.pass : styles.fail}>
          {ratio.toFixed(2)}:1{' '}
          {pair.never
            ? `✗ never use (needs ${pair.need})`
            : passes
              ? `✓ (needs ${pair.need})`
              : `✗ needs ${pair.need}`}
        </span>
      </div>
    </div>
  )
}

const TYPE_SAMPLES = [
  { token: 'type-h1', el: <h1>Bookings</h1> },
  { token: 'type-h2', el: <h2>Aiko Tanaka</h2> },
  { token: 'type-h3 (section label)', el: <h3>Money</h3> },
  { token: 'type-body', el: <p>The held payment is released to you and the customer is told.</p> },
  {
    token: 'type-body-sm (tables)',
    el: <p className={styles.bodySm}>Osaka Namba · Deluxe twin × 1 · ¥43,200 · ₩412,000</p>,
  },
  {
    token: 'Japanese and Korean data',
    el: (
      <p className={styles.bodySm}>
        田中 愛子 · 大阪難波 · デラックスツイン × 1 &nbsp;|&nbsp; 김민준 · 서울 강남 · 스탠다드 더블
        × 2
      </p>
    ),
  },
  { token: 'type-h2 with Japanese', el: <h2>田中 愛子 (Aiko Tanaka)</h2> },
  { token: 'type-h2 with Korean', el: <h2>김민준 (Kim Min-jun)</h2> },
  { token: 'type-caption (hints)', el: <p className={styles.caption}>3 nights · 2 adults</p> },
  {
    token: 'type-mono (IDs)',
    el: <p className={styles.mono}>bkg-88990011-2233-4455-6677-8899aabbccdd</p>,
  },
]

const VARIANTS: { variant: ButtonVariant; label: string }[] = [
  { variant: 'accent', label: 'Approve booking' },
  { variant: 'primary', label: 'Save room' },
  { variant: 'secondary', label: 'Cancel booking' },
  { variant: 'danger', label: 'Archive room' },
  { variant: 'ghost', label: 'Archive' },
]

export function TokenSheetPage() {
  return (
    <div className={styles.page}>
      <aside className={styles.side}>
        <div className={styles.brand}>
          <BrandLockup />
        </div>
        <ul className={styles.nav}>
          <li>
            <a className={styles.on} href="#colours">
              Bookings <span className={styles.count}>3</span>
            </a>
          </li>
          <li>
            <a href="#type">Branches and rooms</a>
          </li>
          <li>
            <a href="#buttons">Room search</a>
          </li>
          <li>
            <a href="#fields">Discounts</a>
          </li>
        </ul>
        <div className={styles.foot}>
          <div className={styles.who}>
            <span className={styles.initials} aria-hidden="true">
              SS
            </span>
            <div>
              Sakura Stay Co.<small>reception@sakurastay.jp</small>
            </div>
          </div>
        </div>
      </aside>

      <main className={styles.main}>
        <header>
          <h1>Token sheet</h1>
          <p className={styles.intro}>
            Every design token and shared component in one place. Colours and contrast ratios are
            read from the live CSS, so this page shows what the app really uses. Development only.
          </p>
        </header>

        <section id="colours" className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Colours</h2>
            <span>Palette "Sumi frame". Ratios checked against WCAG 2.1 AA.</span>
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
        </section>

        <section id="type" className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Type</h2>
            <span>Zen Kaku Gothic New 900 headings · IBM Plex Sans body · IBM Plex Mono IDs</span>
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
            <span>Persimmon only for the one main action in view. Tab to see the focus ring.</span>
          </div>
          <Card>
            <div className={styles.section}>
              {[
                { name: 'Default' },
                { name: 'Disabled', disabled: true },
                { name: 'Busy', busy: true },
              ].map((state) => (
                <div key={state.name} className={styles.row}>
                  <span className={styles.stateLabel}>{state.name}</span>
                  {VARIANTS.map((v) => (
                    <Button
                      key={v.variant}
                      variant={v.variant}
                      disabled={state.disabled}
                      busy={state.busy}
                    >
                      {v.label}
                    </Button>
                  ))}
                </div>
              ))}
              <div className={styles.row}>
                <span className={styles.stateLabel}>Small</span>
                {VARIANTS.map((v) => (
                  <Button key={v.variant} variant={v.variant} size="small">
                    {v.label}
                  </Button>
                ))}
              </div>
            </div>
          </Card>
        </section>

        <section id="fields" className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Fields</h2>
            <span>Errors show a symbol and words, not colour alone.</span>
          </div>
          <Card>
            <div className={styles.grid3}>
              <TextField label="Room name" defaultValue="Deluxe twin" />
              <TextField
                label="Price per night (JPY)"
                defaultValue="16,000"
                hint="Before any Premium discount"
              />
              <TextField
                label="Email"
                defaultValue="reception@"
                error="Enter an email like name@example.com"
              />
              <TextField
                label="Country of residence"
                defaultValue="Japan"
                disabled
                hint="Change it in Profile"
              />
              <TextField label="Search" placeholder="Search guest name or booking ID" />
            </div>
          </Card>
        </section>

        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Status and messages</h2>
            <span>
              Quiet: an ink word with a coloured dot; only failures turn red. Messages are white
              with a coloured icon. A save is confirmed next to its button.
            </span>
          </div>
          <div className={styles.row}>
            <StatusPill tone="warning">Pending approval</StatusPill>
            <StatusPill tone="info">Payment held</StatusPill>
            <StatusPill tone="success">Released to you</StatusPill>
            <StatusPill tone="warning">Refund pending</StatusPill>
            <StatusPill tone="error">Refund failed</StatusPill>
            <StatusPill tone="neutral">Refunded</StatusPill>
            <StatusPill tone="neutral">Cancelled by customer</StatusPill>
            <StatusPill tone="success">Confirmed</StatusPill>
          </div>
          <div className={styles.section}>
            <Alert tone="info">Asking the Customer Portal for your latest ratings…</Alert>
            <div className={styles.row}>
              <Button>Save changes</Button>
              <InlineNote>Saved just now</InlineNote>
            </div>
            <Alert tone="warning" action={<Button size="small">Renew</Button>}>
              Your partner network listing ends on 11 Dec 2026 (in 2 days).
            </Alert>
            <Alert
              tone="error"
              action={
                <Button size="small" variant="secondary">
                  Try again
                </Button>
              }
            >
              Couldn't load bookings.
            </Alert>
          </div>
        </section>

        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Table</h2>
            <span>
              Selected row: white with an ink frame. Hover: grey. Names may be in kanji, kana or
              Hangul.
            </span>
          </div>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Booking ID</th>
                <th>Guest</th>
                <th>Branch · room</th>
                <th>Stay</th>
                <th className={styles.num}>Total</th>
              </tr>
            </thead>
            <tbody>
              <tr className={styles.selected}>
                <td className={styles.mono}>…aabbccdd</td>
                <td>
                  <b>Aiko Tanaka</b>
                  <div className={styles.sub}>Premium member</div>
                </td>
                <td>Osaka Namba · Deluxe twin × 1</td>
                <td>
                  12–15 Jan 2027<div className={styles.sub}>3 nights · 2 adults</div>
                </td>
                <td className={styles.num}>¥43,200</td>
              </tr>
              <tr className={styles.hover}>
                <td className={styles.mono}>…0e9a1956</td>
                <td>
                  <b>佐藤 春樹</b>
                  <div className={styles.sub}>Sato Haruki · hover</div>
                </td>
                <td>京都祇園 · 和室 × 1</td>
                <td>
                  2–4 Feb 2027<div className={styles.sub}>2 nights · 1 adult</div>
                </td>
                <td className={styles.num}>¥31,600</td>
              </tr>
              <tr>
                <td className={styles.mono}>…7a8b3307</td>
                <td>
                  <b>Kim Min-jun</b>
                </td>
                <td>Seoul Gangnam · Standard double × 2</td>
                <td>
                  18–20 Jan 2027<div className={styles.sub}>2 nights · 3 adults, 1 child</div>
                </td>
                <td className={styles.num}>₩412,000</td>
              </tr>
            </tbody>
          </table>
        </section>

        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Dialog</h2>
            <span>Floating surfaces are the only things with a shadow.</span>
          </div>
          <div className={styles.dialogStage}>
            <div className={styles.dialog} role="presentation">
              <h2>Approve booking for Aiko Tanaka?</h2>
              <p>
                Deluxe twin × 1, 12–15 Jan 2027. The held ¥43,200 is released to you and the
                customer is told.
              </p>
              <div className={styles.dialogActions}>
                <Button variant="secondary">Not now</Button>
                <Button variant="accent">Approve booking</Button>
              </div>
            </div>
          </div>
        </section>

        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Paper-window lattice</h2>
            <span>
              Shoji / changhoji hairlines with identical panes. Page header: rows end on the tab
              underline. Sidebar: the same rows, resting on the account divider.
            </span>
          </div>
          <div className={styles.latticeDemo}>
            <div className={styles.latticeSide}>
              <Lattice placement="sidebar" columns={8} rows={5} rowHeight={39} offset={98} />
              <div className={styles.latticeFoot}>
                <span className={styles.initials} aria-hidden="true">
                  SS
                </span>
                <div>
                  Sakura Stay Co.<small>reception@sakurastay.jp</small>
                </div>
              </div>
            </div>
            <div className={styles.latticeHeader}>
              <Lattice placement="header" columns={20} rows={3} rowHeight={39} />
              <h1>Bookings</h1>
              <div className={styles.latticeTabs}>
                <span>Pending 3</span>
                <span>Confirmed 12</span>
                <span>Cancelled 2</span>
                <span>Archived</span>
              </div>
            </div>
          </div>
        </section>

        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Seal</h2>
            <span>
              RS hakubun. Brand mark, not a status. Texture from 64 px; crisp below. Every use is
              listed.
            </span>
          </div>
          <Card>
            <div className={styles.sealUses}>
              <figure>
                <Seal size={36} label="RoomScanner seal" />
                <figcaption>Logo, 36 px: sidebar, phone top bar, favicon</figcaption>
              </figure>
              <figure>
                <Seal size={64} label="RoomScanner seal" />
                <figcaption>Logo, 64 px: sign-in and sign-up pages</figcaption>
              </figure>
              <figure>
                <Seal size={128} label="RoomScanner seal" />
                <figcaption>Logo, 128 px: empty and error pages (404, unavailable)</figcaption>
              </figure>
              <figure>
                <span className={styles.confirmed}>
                  <Seal kind="stamp" size={26} />
                  <StatusPill tone="success">Confirmed</StatusPill>
                </span>
                <figcaption>
                  Stamp, 26 px: beside "Confirmed" in booking rows and the panel
                </figcaption>
              </figure>
              <figure>
                <Seal kind="stamp" size={96} label="Approved stamp" />
                <figcaption>Stamp, 96 px: the approve result, with the press animation</figcaption>
              </figure>
            </div>
          </Card>
        </section>
      </main>
    </div>
  )
}

export default TokenSheetPage

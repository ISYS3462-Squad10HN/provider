/*
 * Sample backend for development without the gateway (npm run dev:mock).
 * It answers the same paths as the gateway, so every screen, hook and service runs unchanged.
 * Loaded only when VITE_MOCK_API is "true" in a development build; never part of a production build.
 * Sign in with reception@sakurastay.jp / sakura-demo (any other password shows the wrong-password message).
 */
import type { Booking, BookingTab } from '@/modules/bookings/services/bookingService'
import type { Room, RoomUpdate } from '@/modules/catalogue/services/catalogueService'
import { API_BASE } from '@/shared/config/urls'
import room1 from './photos/room-1.jpg'
import room2 from './photos/room-2.jpg'
import room3 from './photos/room-3.jpg'

const DEMO_EMAIL = 'reception@sakurastay.jp'
const DEMO_PASSWORD = 'sakura-demo'
const SESSION_KEY = 'mock-api-signed-in'
const PAGE_SIZE = 8
const LATENCY_MS = 350

const provider = { id: 'prov-sakura', email: DEMO_EMAIL, companyName: 'Sakura Stay Co.' }

const branches = [
  { id: 'br-osaka', name: 'Osaka Namba', currency: 'JPY' },
  { id: 'br-kyoto', name: 'Kyoto Gion', currency: 'JPY' },
  { id: 'br-seoul', name: 'Seoul Gangnam', currency: 'KRW' },
  { id: 'br-busan', name: 'Busan Haeundae', currency: 'KRW' },
]

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString()
const day = (iso: string) => `${iso}T15:00:00Z`

type Seed = [
  guest: string,
  premium: boolean,
  branch: number,
  room: string,
  rooms: number,
  checkIn: string,
  checkOut: string,
  adults: number,
  children: number,
  nightly: number,
  discountPct: number,
  status: Booking['status'],
  archived: boolean,
  requestedHoursAgo: number,
]

const seeds: Seed[] = [
  [
    'Aiko Tanaka',
    true,
    0,
    'Deluxe twin',
    1,
    '2027-01-12',
    '2027-01-15',
    2,
    0,
    16000,
    10,
    'PENDING',
    false,
    2,
  ],
  [
    'Kim Min-jun',
    false,
    2,
    'Standard double',
    2,
    '2027-01-18',
    '2027-01-20',
    3,
    1,
    103000,
    0,
    'PENDING',
    false,
    4,
  ],
  [
    'Sato Haruki',
    false,
    1,
    'Japanese-style room',
    1,
    '2027-02-02',
    '2027-02-04',
    1,
    0,
    15800,
    0,
    'PENDING',
    false,
    13,
  ],
  [
    '山本 さくら',
    true,
    1,
    'Garden suite',
    1,
    '2027-02-10',
    '2027-02-12',
    2,
    1,
    42000,
    10,
    'PENDING',
    false,
    30,
  ],
  [
    'Lee Ji-woo',
    false,
    3,
    'Ocean view double',
    1,
    '2027-01-08',
    '2027-01-11',
    2,
    0,
    128000,
    0,
    'CONFIRMED',
    false,
    50,
  ],
  [
    'Emma Laurent',
    false,
    0,
    'Deluxe twin',
    1,
    '2027-01-05',
    '2027-01-07',
    2,
    0,
    16000,
    0,
    'CONFIRMED',
    false,
    70,
  ],
  [
    '박서준',
    true,
    2,
    'Executive king',
    1,
    '2026-12-27',
    '2026-12-30',
    1,
    0,
    189000,
    10,
    'CONFIRMED',
    false,
    96,
  ],
  [
    'Nakamura Ren',
    false,
    0,
    'Bunk room',
    2,
    '2026-12-22',
    '2026-12-24',
    4,
    0,
    7200,
    0,
    'CONFIRMED',
    false,
    140,
  ],
  [
    'Olivia Chen',
    false,
    1,
    'Japanese-style room',
    1,
    '2026-12-19',
    '2026-12-21',
    2,
    0,
    15800,
    0,
    'CONFIRMED',
    false,
    170,
  ],
  [
    'Choi Yuna',
    false,
    3,
    'Standard twin',
    1,
    '2026-12-15',
    '2026-12-16',
    2,
    0,
    89000,
    0,
    'CANCELLED',
    false,
    200,
  ],
  [
    'Daniel Park',
    true,
    2,
    'Standard double',
    1,
    '2027-01-02',
    '2027-01-04',
    2,
    0,
    103000,
    10,
    'CANCELLED',
    false,
    230,
  ],
  [
    'Ito Mei',
    false,
    0,
    'Deluxe twin',
    1,
    '2026-11-20',
    '2026-11-22',
    2,
    0,
    16000,
    0,
    'CONFIRMED',
    true,
    600,
  ],
  [
    'Jung Hoon',
    false,
    3,
    'Ocean view double',
    1,
    '2026-11-12',
    '2026-11-14',
    2,
    0,
    128000,
    0,
    'CANCELLED',
    true,
    700,
  ],
]

const hex = (n: number, len: number) => (n * 2654435761).toString(16).padStart(len, '0').slice(-len)

function makeBooking(seed: Seed, index: number): Booking {
  const [
    guest,
    premium,
    b,
    room,
    rooms,
    checkIn,
    checkOut,
    adults,
    children,
    nightly,
    pct,
    status,
    archived,
    ago,
  ] = seed
  const branch = branches[b]
  const nights = Math.round((Date.parse(checkOut) - Date.parse(checkIn)) / 86_400_000)
  const subtotal = nightly * nights * rooms
  const discount = pct ? Math.round((subtotal * pct) / 100) : 0
  const total = subtotal - discount
  const id =
    index === 0
      ? 'bkg-88990011-2233-4455-6677-8899aabbccdd'
      : `bkg-${hex(index + 7, 8)}-${hex(index + 3, 4)}-4${hex(index, 3)}-8${hex(index + 9, 3)}-${hex(index + 11, 12)}`
  const money = new Intl.NumberFormat('en', {
    style: 'currency',
    currency: branch.currency,
  }).format(total)
  const history = [
    { at: hoursAgo(ago), text: 'Requested by the guest' },
    { at: hoursAgo(ago), text: `Payment of ${money} held` },
  ]
  if (status === 'CONFIRMED')
    history.push({ at: hoursAgo(ago - 1), text: 'Approved; payment sent to you' })
  if (status === 'CANCELLED')
    history.push({ at: hoursAgo(ago - 1), text: 'Cancelled; refund sent to the guest' })
  return {
    id,
    guestName: guest,
    guestEmail: emailFor(guest, index),
    premiumMember: premium,
    branchId: branch.id,
    branchName: branch.name,
    roomName: room,
    roomPhotoUrl: index % 5 === 4 ? null : [room1, room2, room3][index % 3],
    roomCount: rooms,
    checkIn: day(checkIn),
    checkOut: day(checkOut),
    adults,
    children,
    status,
    cancelledBy: status === 'CANCELLED' ? (index % 2 ? 'CUSTOMER' : 'PROVIDER') : null,
    decidedAt: status === 'PENDING' ? null : hoursAgo(ago - 1),
    archived,
    paymentStatus:
      status === 'PENDING'
        ? 'HELD'
        : status === 'CONFIRMED'
          ? 'RELEASED'
          : guest === 'Daniel Park'
            ? 'FAILED'
            : 'REFUNDED',
    refundFailureReason: guest === 'Daniel Park' ? 'the card has expired' : null,
    nightlyPrice: nightly,
    discount: pct ? { name: `Winter ${pct}%`, amount: discount } : null,
    totalPrice: total,
    currency: branch.currency,
    createdAt: hoursAgo(ago),
    history,
  }
}

function emailFor(guest: string, index: number) {
  const ascii = guest
    .toLowerCase()
    .replace(/[^a-z]+/g, '.')
    .replace(/^\.|\.$/g, '')
  return `${ascii || `guest${index + 1}`}@example.com`
}

const bookings = seeds.map(makeBooking)

// CC0 photos from Wikimedia Commons (see dev/photos/CREDITS.md); only bundled into development builds.
const photos = [
  { id: 'ph-1', url: room1, name: 'deluxe-twin-1.jpg', description: 'King bed with reading lamps' },
  {
    id: 'ph-2',
    url: room2,
    name: 'deluxe-twin-2.jpg',
    description: 'Two queen beds by the window',
  },
  { id: 'ph-3', url: room3, name: 'deluxe-twin-3.jpg', description: '' },
]

const rooms: Room[] = [
  {
    id: 'rm-deluxe-twin',
    branchId: 'br-osaka',
    branchName: 'Osaka Namba',
    name: 'Deluxe twin',
    type: 'SINGLE_TWIN_BED',
    description: 'Quiet room on a high floor with two single beds and a view over Namba.',
    count: 10,
    maxGuests: 2,
    nightlyPrice: 16000,
    currency: 'JPY',
    amenities: ['FREE_WIFI', 'WASHING_MACHINE'],
    discountPackageId: 'dp-winter',
    onPartnerSites: true,
    photos,
  },
]

const discountPackages = [
  { id: 'dp-winter', name: 'Winter 10%' },
  { id: 'dp-long-stay', name: 'Long stay 15%' },
]

class Reply {
  readonly status: number
  readonly body: unknown

  constructor(status: number, body?: unknown) {
    this.status = status
    this.body = body
  }
}

const inTab = (b: Booking, tab: BookingTab) =>
  tab === 'ARCHIVED' ? b.archived : !b.archived && b.status === tab

function route(method: string, path: string, params: URLSearchParams, body: unknown): Reply {
  const signedIn = sessionStorage.getItem(SESSION_KEY) === '1'
  const session = () => new Reply(200, { accessToken: 'mock-token', provider })

  if (method === 'POST' && path === '/auth/login') {
    const { identifier, password } = body as { identifier: string; password: string }
    if (identifier.toLowerCase() !== DEMO_EMAIL || password !== DEMO_PASSWORD) {
      return new Reply(401, { message: 'Wrong email or password' })
    }
    sessionStorage.setItem(SESSION_KEY, '1')
    return session()
  }
  if (method === 'POST' && path === '/auth/refresh') return signedIn ? session() : new Reply(401)
  if (method === 'POST' && path === '/auth/logout') {
    sessionStorage.removeItem(SESSION_KEY)
    return new Reply(204)
  }
  if (!signedIn) return new Reply(401)

  if (method === 'GET' && path === '/branches')
    return new Reply(
      200,
      branches.map(({ id, name }) => ({ id, name })),
    )

  if (method === 'GET' && path === '/bookings/counts') {
    const branchId = params.get('branchId')
    const mine = bookings.filter((b) => !branchId || b.branchId === branchId)
    const count = (tab: BookingTab) => mine.filter((b) => inTab(b, tab)).length
    return new Reply(200, {
      PENDING: count('PENDING'),
      CONFIRMED: count('CONFIRMED'),
      CANCELLED: count('CANCELLED'),
      ARCHIVED: count('ARCHIVED'),
    })
  }

  if (method === 'GET' && path === '/bookings') {
    const tab = (params.get('tab') ?? 'PENDING') as BookingTab
    const q = (params.get('q') ?? '').trim().toLowerCase()
    const branchId = params.get('branchId')
    const start = Number(params.get('cursor') ?? 0)
    const rows = bookings
      .filter((b) => inTab(b, tab))
      .filter((b) => !branchId || b.branchId === branchId)
      .filter((b) => !q || b.guestName.toLowerCase().includes(q) || b.id.toLowerCase().includes(q))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    const items = rows.slice(start, start + PAGE_SIZE)
    const next = start + PAGE_SIZE < rows.length ? String(start + PAGE_SIZE) : null
    return new Reply(200, { items, nextCursor: next })
  }

  const bookingMatch = path.match(/^\/bookings\/([^/]+)(?:\/(approval|cancellation|archive))?$/)
  if (bookingMatch) {
    const booking = bookings.find((b) => b.id === decodeURIComponent(bookingMatch[1]))
    if (!booking) return new Reply(404, { message: 'Booking not found' })
    const action = bookingMatch[2]
    if (method === 'GET' && !action) return new Reply(200, booking)
    if (method === 'POST' && action === 'approval' && booking.status === 'PENDING') {
      booking.status = 'CONFIRMED'
      booking.paymentStatus = 'RELEASED'
      booking.decidedAt = new Date().toISOString()
      booking.history.push({
        at: new Date().toISOString(),
        text: 'Approved; payment sent to you',
      })
      return new Reply(200, booking)
    }
    if (method === 'POST' && action === 'cancellation' && booking.status !== 'CANCELLED') {
      booking.status = 'CANCELLED'
      booking.cancelledBy = 'PROVIDER'
      booking.paymentStatus = 'REFUNDED'
      booking.decidedAt = new Date().toISOString()
      booking.history.push({
        at: new Date().toISOString(),
        text: 'Cancelled; refund sent to the guest',
      })
      return new Reply(200, booking)
    }
    if (method === 'POST' && action === 'archive' && booking.status !== 'PENDING') {
      booking.archived = true
      return new Reply(200, booking)
    }
    return new Reply(409, { message: 'This booking was changed by someone else.' })
  }

  const roomMatch = path.match(/^\/branches\/([^/]+)\/rooms\/([^/]+)(\/photos)?$/)
  if (roomMatch) {
    const room = rooms.find((r) => r.branchId === roomMatch[1] && r.id === roomMatch[2])
    if (!room) return new Reply(404, { message: 'Room not found' })
    if (method === 'GET' && !roomMatch[3]) return new Reply(200, room)
    if (method === 'PUT' && !roomMatch[3]) {
      const { photos: order, ...update } = body as RoomUpdate
      Object.assign(room, update)
      room.photos = order.flatMap(({ id, description }) => {
        const found = room.photos.find((p) => p.id === id)
        return found ? [{ ...found, description }] : []
      })
      return new Reply(200, room)
    }
    if (method === 'POST' && roomMatch[3]) {
      const files = (body as FormData).getAll('photos') as File[]
      const added = files.map((file, i) => ({
        id: `ph-new-${Date.now()}-${i}`,
        url: URL.createObjectURL(file),
        name: file.name,
        description: '',
      }))
      room.photos.push(...added)
      return new Reply(200, added)
    }
  }

  if (method === 'GET' && path === '/discount-packages') return new Reply(200, discountPackages)
  if (method === 'GET' && path === '/subscriptions/partner-network')
    return new Reply(200, {
      active: true,
      endsAt: new Date(Date.now() + 12 * 86_400_000).toISOString(),
    })

  return new Reply(404, { message: `No sample answer for ${method} ${path}` })
}

/** Answers API calls in the browser instead of sending them to the gateway. */
export function installMockApi() {
  const realFetch = window.fetch.bind(window)

  window.fetch = async (input, init) => {
    const url = new URL(
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
      location.origin,
    )
    if (url.origin !== location.origin || !url.pathname.startsWith(API_BASE))
      return realFetch(input, init)

    const method = (init?.method ?? 'GET').toUpperCase()
    const raw = init?.body
    const body = typeof raw === 'string' ? JSON.parse(raw) : raw
    await new Promise((resolve) => setTimeout(resolve, LATENCY_MS))

    const reply = route(method, url.pathname.slice(API_BASE.length), url.searchParams, body)
    return reply.body === undefined || reply.status === 204
      ? new Response(null, { status: reply.status })
      : new Response(JSON.stringify(reply.body), {
          status: reply.status,
          headers: { 'Content-Type': 'application/json' },
        })
  }
}

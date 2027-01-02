/*
 * Sample backend for development without the gateway (npm run dev:mock).
 * It answers the same paths as the gateway, so every screen, hook and service runs unchanged.
 * With VITE_LIVE_API (npm run dev:live) the addresses listed there go to the real services instead.
 * Loaded only when VITE_MOCK_API is "true" in a development build; never part of a production build.
 * Sign in with reception@sakurastay.jp / sakura-demo (any other password shows the wrong-password message).
 * To see a new provider (no category, branches, rooms, packages or bookings), run
 * sessionStorage.setItem('mock-api-empty', '1') and reload.
 * Partner network (W-10) starts "ending in 12 days". To see another state, run
 * sessionStorage.setItem('mock-partner-start', 'none' | 'active' | 'expired' | 'ending'),
 * sessionStorage.removeItem('mock-partner-network') and reload.
 * Profile (W-09) belongs to a password account. To see a Google account instead, run
 * sessionStorage.setItem('mock-google', '1') and reload. The current password for D-08 is the demo password.
 * Loading and error states: sessionStorage.setItem('mock-latency', '4000') slows every answer;
 * sessionStorage.setItem('mock-fail', '/providers/me') makes the profile fail to load.
 * sessionStorage.setItem('mock-fail', '/providers/me/logo') makes the logo upload fail after the fields save.
 * Service down (S-02): sessionStorage.setItem('mock-down', '/auth/login') or ('mock-down', '/bookings') answers
 * 503 for every address starting with it.
 * Session ran out (S-03): while signed in, run sessionStorage.removeItem('mock-api-signed-in'), then click on.
 * Google sign-in goes to /dev/google, which stands in for Google: a known account, or a new one for F-05.
 * A new account with phone +81 90 0000 0000 gets "already used" (409).
 * Room search (W-12): Osaka has two pages of providers, Gangneung none; about half the providers have a sample logo; a provider
 * matches only if the chosen rooms are free every night and hold all the guests. sessionStorage.setItem('mock-search-partial',
 * '1') marks results as partial; sessionStorage.setItem('mock-down', '/search') makes the search unavailable;
 * sessionStorage.setItem('mock-ratings-down', '1') leaves only the ratings and comments out.
 */
import type { RegistrationRequest } from '@/modules/auth/services/registrationService'
import type { Booking, BookingTab } from '@/modules/bookings/services/bookingService'
import type {
  ArchivedRoom,
  City,
  CountryCode,
  ProviderCategory,
  ProviderRatings,
  ProviderRooms,
  Room,
  SearchResult,
  Stay,
} from '@/modules/catalogue/services/catalogueService'
import type { Policy } from '@/modules/discounts/services/discountService'
import { callingCodes } from '@/modules/auth'
import type { Profile, ProfileUpdate } from '@/modules/profile/services/profileService'
import type {
  CheckoutStatus,
  PartnerNetwork,
  PartnerPayment,
} from '@/modules/subscription/services/subscriptionService'
import { API_BASE, urls } from '@/shared/config/urls'
import { formatDate } from '@/shared/format'
import room1 from './photos/room-1.jpg'
import room2 from './photos/room-2.jpg'
import room3 from './photos/room-3.jpg'

const DEMO_EMAIL = 'reception@sakurastay.jp'
/** As the account service stores it; it compares sign-in numbers character by character. */
const DEMO_PHONE = '+819012345678'
let demoPassword = 'sakura-demo'
const SESSION_KEY = 'mock-api-signed-in'
const PAGE_SIZE = 8
const LATENCY_MS = 350

// ---- Profile (W-09, D-05, D-08) ----
const google = () => sessionStorage.getItem('mock-google') === '1'

const demoProfile: Profile = {
  id: 'prov-sakura',
  companyName: 'Sakura Stay Co.',
  category: 'HOTEL',
  email: google() ? 'sakura.stay.osaka@gmail.com' : DEMO_EMAIL,
  phone: '+819012345678',
  address: '2-14-7 Namba, Chuo-ku, Osaka 542-0076',
  countryCode: 'JP',
  logoUrl: null,
  authMethod: google() ? 'SSO' : 'LOCAL',
}
const profile: Profile = {
  ...demoProfile,
  ...JSON.parse(sessionStorage.getItem('mock-provider-profile') ?? '{}'),
}
const keepProfile = () => {
  if (profile.id === demoProfile.id) {
    sessionStorage.setItem('mock-provider-profile', JSON.stringify({ ...profile, logoUrl: null }))
  }
}
let registeredUser: { profile: Profile; password: string; active: boolean } | undefined
const activations = new Map<string, { email: string; expiresAt: number }>()

// When the country can change again (two months after the last change).
let nextMoveAt: Date | null = null

// Country of residence: every country (the account service lists all ISO countries, PR #89).
const countryList = callingCodes
  .map(({ country, name }) => ({ code: country, name }))
  .sort((a, b) => a.name.localeCompare(b.name))

function profileRoutes(method: string, path: string, body: unknown): Reply | null {
  // sessionStorage 'mock-fail' = '/providers/me' makes that address fail, to look at error states.
  if (method === 'GET' && path === '/providers/me')
    return sessionStorage.getItem('mock-fail') === path
      ? new Reply(503, { detail: 'Account service unavailable' })
      : new Reply(200, profile)
  if (method === 'PUT' && path === '/providers/me') {
    const { companyName, category, phone, address, ...other } = body as ProfileUpdate
    const invalid = (field: string) =>
      new Reply(400, { detail: 'Invalid request', errors: [{ field, message: 'Invalid value' }] })
    // Anything else, such as the email, is refused.
    if (Object.keys(other).length) return invalid('request')
    if (!/^\+[1-9][0-9]{1,14}$/.test(phone)) return invalid('phone')
    if (phone === '+819000000000')
      return new Reply(409, {
        detail: 'Profile could not be updated',
        errors: [{ field: 'phone', message: 'Already in use' }],
      })
    Object.assign(profile, {
      companyName,
      category: category ?? profile.category,
      phone,
      address,
    })
    keepProfile()
    return new Reply(200, profile)
  }
  if (method === 'POST' && path === '/providers/me/logo') {
    // 'mock-fail' = '/providers/me/logo': the fields save, then the logo fails.
    if (sessionStorage.getItem('mock-fail') === path)
      return new Reply(503, { detail: 'Logo storage unavailable' })
    const file = (body as FormData).get('file') as File
    profile.logoUrl = URL.createObjectURL(file)
    return new Reply(200, profile)
  }
  if (method === 'DELETE' && path === '/providers/me/logo') {
    profile.logoUrl = null
    return new Reply(204)
  }
  if (method === 'PUT' && path === '/providers/me/country') {
    const { countryCode } = body as { countryCode: string }
    if (countryCode === profile.countryCode) return new Reply(200, profile)
    if (nextMoveAt)
      return new Reply(409, {
        detail: 'Country of residence can only be changed once every two months',
        code: 'COUNTRY_CHANGE_COOLDOWN',
        nextAllowedAt: nextMoveAt.toISOString(),
      })
    nextMoveAt = new Date()
    nextMoveAt.setMonth(nextMoveAt.getMonth() + 2)
    profile.countryCode = countryCode
    keepProfile()
    return new Reply(200, profile)
  }
  if (method === 'POST' && path === '/providers/me/password') {
    const { currentPassword, newPassword } = body as {
      currentPassword: string
      newPassword: string
    }
    if (profile.authMethod === 'SSO')
      return new Reply(403, { detail: 'This account signs in with Google and has no password.' })
    if (currentPassword !== demoPassword)
      return new Reply(422, {
        detail: 'The current password is wrong.',
        errors: [{ field: 'currentPassword', message: 'That isn’t your current password.' }],
      })
    demoPassword = newPassword
    return new Reply(204)
  }
  return null
}

// A few of the catalogue service's cities, with its codes; it lists them by name.
const cities: Record<CountryCode, City[]> = {
  JP: [
    { id: 'JP-FUK', name: 'Fukuoka' },
    { id: 'JP-KYO', name: 'Kyoto' },
    { id: 'JP-BPR', name: 'Naha' },
    { id: 'JP-OSA', name: 'Osaka' },
    { id: 'JP-SPK', name: 'Sapporo' },
    { id: 'JP-TYO', name: 'Tokyo' },
  ],
  KR: [
    { id: 'KR-PUS', name: 'Busan' },
    { id: 'KR-AJV', name: 'Gangneung' },
    { id: 'KR-AMC', name: 'Gyeongju' },
    { id: 'KR-ICN', name: 'Incheon' },
    { id: 'KR-CJU', name: 'Jeju' },
    { id: 'KR-SEL', name: 'Seoul' },
  ],
}
const currencyOf: Record<CountryCode, string> = { JP: 'JPY', KR: 'KRW' }
const cityById = (id: string) => [...cities.JP, ...cities.KR].find((c) => c.id === id)

interface BranchRecord {
  id: string
  name: string
  countryCode: CountryCode
  cityId: string
  address: string
  currency: string
}

const branches: BranchRecord[] = [
  {
    id: 'br-osaka',
    name: 'Osaka Namba',
    countryCode: 'JP',
    cityId: 'JP-OSA',
    address: '2-14-7 Namba, Chuo-ku',
    currency: 'JPY',
  },
  {
    id: 'br-kyoto',
    name: 'Kyoto Gion',
    countryCode: 'JP',
    cityId: 'JP-KYO',
    address: '570-8 Gionmachi Minamigawa, Higashiyama-ku',
    currency: 'JPY',
  },
  {
    id: 'br-seoul',
    name: 'Seoul Gangnam',
    countryCode: 'KR',
    cityId: 'KR-SEL',
    address: '152 Teheran-ro, Gangnam-gu',
    currency: 'KRW',
  },
  {
    id: 'br-busan',
    name: 'Busan Haeundae',
    countryCode: 'KR',
    cityId: 'KR-PUS',
    address: '264 Haeundaehaebyeon-ro, Haeundae-gu',
    currency: 'KRW',
  },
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
    history.push({
      at: hoursAgo(ago - 1),
      text: guest === 'Daniel Park' ? 'Refund failed' : 'Cancelled; refund sent to the guest',
    })
  return {
    id,
    guestName: guest,
    guestEmail: '',
    premiumMember: premium,
    branchId: branch.id,
    branchName: branch.name,
    countryCode: branch.countryCode,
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
    refundFailureReason: guest === 'Daniel Park' ? 'EXPIRED_CARD' : null,
    refundAmount: status === 'CANCELLED' ? total : null,
    refundUpdatedAt: status === 'CANCELLED' ? hoursAgo(ago - 1) : null,
    nightlyPrice: nightly,
    discount: pct ? { name: `Winter ${pct}%`, amount: discount } : null,
    totalPrice: total,
    currency: branch.currency,
    createdAt: hoursAgo(ago),
    history,
  }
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

type RoomSeed = [
  branch: number,
  name: string,
  type: Room['type'],
  count: number,
  guests: number,
  nightly: number,
  amenities: Room['amenities'],
  packageId: string | null,
]

const roomSeeds: RoomSeed[] = [
  [
    0,
    'Deluxe twin',
    'SINGLE_TWIN_BED',
    10,
    2,
    16000,
    ['FREE_WIFI', 'WASHING_MACHINE'],
    'dp-winter',
  ],
  [0, 'Standard double', 'DOUBLE_BED', 14, 2, 11500, ['FREE_WIFI'], null],
  [
    0,
    'Family room with kitchen',
    'DOUBLE_BED',
    4,
    4,
    28900,
    ['FREE_WIFI', 'KITCHEN', 'WASHING_MACHINE', 'PETS_ALLOWED'],
    'dp-long-stay',
  ],
  [0, 'Bunk room', 'BUNK_BED', 6, 4, 3600, ['FREE_WIFI', 'KITCHEN'], null],
  [1, 'Japanese-style room', 'SINGLE_TWIN_BED', 8, 3, 15800, ['FREE_WIFI'], null],
  [1, 'Garden suite', 'DOUBLE_BED', 2, 3, 42000, ['FREE_WIFI', 'KITCHEN'], 'dp-winter'],
  [2, 'Standard double', 'DOUBLE_BED', 12, 2, 103000, ['FREE_WIFI', 'WASHING_MACHINE'], null],
  [2, 'Executive king', 'DOUBLE_BED', 4, 2, 189000, ['FREE_WIFI'], 'dp-winter-kr'],
  [3, 'Ocean view double', 'DOUBLE_BED', 10, 2, 128000, ['FREE_WIFI'], null],
  [3, 'Standard twin', 'SINGLE_TWIN_BED', 8, 2, 89000, [], null],
]

const slug = (text: string) => text.toLowerCase().replace(/[^a-z]+/g, '-')

/** The rooms, with their branch name for the archive. */
const rooms: (Room & { branchName: string })[] = roomSeeds.map(
  ([b, name, type, count, guests, nightly, chosen, packageId], index) => {
    const branch = branches[b]
    return {
      id: index === 0 ? 'rm-deluxe-twin' : `rm-${slug(branch.name)}-${slug(name)}`,
      branchId: branch.id,
      branchName: branch.name,
      name,
      type,
      description:
        index === 0 ? 'Quiet room on a high floor with two single beds and a view over Namba.' : '',
      count,
      maxGuests: guests,
      nightlyPrice: nightly,
      currency: branch.currency,
      amenities: chosen,
      discountPackageId: packageId,
      onPartnerSites: index % 3 !== 2,
      // Every fourth room has no photos yet, to show the grey box.
      photos:
        index === 0 ? photos : index % 4 === 3 ? [] : [{ ...photos[index % 3], id: `ph-${index}` }],
    }
  },
)

const archivedRooms: ArchivedRoom[] = [
  {
    id: 'rm-osaka-economy-single',
    name: 'Economy single',
    branchId: 'br-osaka',
    branchName: 'Osaka Namba',
    count: 6,
    coverPhotoUrl: room2,
    archivedAt: '2026-11-03T02:00:00Z',
  },
  {
    id: 'rm-seoul-ondol-room',
    name: 'Ondol room',
    branchId: 'br-seoul',
    branchName: 'Seoul Gangnam',
    count: 2,
    coverPhotoUrl: null,
    archivedAt: '2026-10-18T05:30:00Z',
  },
]

type PolicyRecord = Policy & { countryCode: CountryCode }

const samplePolicy = (
  countryCode: CountryCode,
  policyId: string,
  packageName: string,
  discountPercentage: number,
  createdAt: string,
  endedAt?: string,
): PolicyRecord => ({
  countryCode,
  policyId,
  packageName,
  discountPercentage,
  active: endedAt === undefined,
  createdAt,
  endedAt,
})

// Three active packages with rooms (one in Korea), one active with none yet, one that hasn't started, and one ended
// (W-07 states).
const discountPolicies: PolicyRecord[] = [
  samplePolicy('JP', 'dp-winter', 'Winter 10%', 10, '2026-12-01T01:00:00Z'),
  samplePolicy('KR', 'dp-winter-kr', 'Winter 10%', 10, '2026-12-01T01:05:00Z'),
  samplePolicy('JP', 'dp-autumn', 'Autumn 8%', 8, '2026-11-20T03:30:00Z'),
  samplePolicy('JP', 'dp-long-stay', 'Long stay 15%', 15, '2026-10-15T02:00:00Z'),
  {
    ...samplePolicy('JP', 'dp-spring', 'Spring 12%', 12, '2026-12-20T02:00:00Z'),
    startsOn: '2027-03-20',
  },
  samplePolicy(
    'JP',
    'dp-golden-week',
    'Golden Week 5%',
    5,
    '2026-04-20T00:00:00Z',
    '2026-05-07T09:00:00Z',
  ),
]

const storedDiscounts = sessionStorage.getItem('mock-provider-discounts')
if (storedDiscounts) {
  const saved = JSON.parse(storedDiscounts) as {
    policies: PolicyRecord[]
    assignments: Record<string, string | null>
  }
  discountPolicies.splice(0, discountPolicies.length, ...saved.policies)
  for (const room of rooms) {
    if (room.id in saved.assignments) room.discountPackageId = saved.assignments[room.id]
  }
}

function keepDiscounts() {
  sessionStorage.setItem(
    'mock-provider-discounts',
    JSON.stringify({
      policies: discountPolicies,
      assignments: Object.fromEntries(rooms.map((room) => [room.id, room.discountPackageId])),
    }),
  )
}

if (sessionStorage.getItem('mock-api-empty') === '1') {
  for (const sample of [branches, rooms, archivedRooms, discountPolicies, bookings])
    sample.length = 0
  profile.category = null
}

const pendingFor = (branchId: string, roomName?: string) =>
  bookings.filter(
    (b) =>
      b.status === 'PENDING' &&
      !b.archived &&
      b.branchId === branchId &&
      (!roomName || b.roomName === roomName),
  ).length

// ---- Branches and rooms, as the catalogue service answers (services/provider-property) ----
const branchView = (record: BranchRecord) => ({
  branchId: record.id,
  name: record.name,
  address: record.address,
  cityCode: record.cityId,
  currency: record.currency,
})

const roomView = (room: Room) => ({
  roomId: room.id,
  branchId: room.branchId,
  name: room.name,
  roomType: room.type,
  description: room.description,
  sharedOnPartnerSites: room.onPartnerSites,
  listedQuantity: room.count,
  maxGuests: room.maxGuests,
  nightlyPrice: room.nightlyPrice,
  currency: room.currency,
  amenities: [...room.amenities].sort(),
  policyId: room.discountPackageId,
  images: room.photos.map((p) => ({
    imageId: p.id,
    url: p.url,
    caption: p.description || null,
  })),
})

interface CatalogueRoomInput {
  name: string
  roomType: Room['type']
  description: string | null
  sharedOnPartnerSites: boolean
  listedQuantity: number
  maxGuests: number
  nightlyPrice: number
  currency: string
  amenities: Room['amenities']
  policyId: string | null
}

const catalogueMissing = () => new Reply(404, { message: 'Catalogue item not found.' })

/** The catalogue service leaves empty fields out instead of sending null. */
const withoutEmpty = ({ status, body }: Reply) =>
  new Reply(status, body && JSON.parse(JSON.stringify(body, (_key, value) => value ?? undefined)))

function catalogueRoutes(method: string, path: string, body: unknown): Reply {
  const [, , country, ...rest] = path.split('/').map(decodeURIComponent)
  if (country !== 'JP' && country !== 'KR')
    return new Reply(400, { message: 'Unsupported country.' })
  const [what, id, inside] = rest
  const mine = branches.filter((b) => b.countryCode === country)
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name)
  const countryOfRoom = (branchId: string) => branches.find((b) => b.id === branchId)?.countryCode

  if (what === 'markets' && method === 'GET')
    return new Reply(
      200,
      cities[country].map((c) => ({
        countryCode: country,
        cityCode: c.id,
        name: c.name,
        timeZone: country === 'JP' ? 'Asia/Tokyo' : 'Asia/Seoul',
      })),
    )

  // A new Google account hasn't chosen a category yet.
  const incomplete = () =>
    profile.category ? null : new Reply(400, { message: 'Complete the provider category first.' })

  if (what === 'branches' && !id) {
    if (method === 'GET') return new Reply(200, [...mine].sort(byName).map(branchView))
    if (method === 'POST') {
      const input = body as { name: string; address: string; cityCode: string }
      const refusal = incomplete()
      if (refusal) return refusal
      if (!cities[country].some((c) => c.id === input.cityCode))
        return new Reply(400, { message: 'City does not belong to this country.' })
      const record: BranchRecord = {
        id: `br-${slug(input.name)}-${Date.now().toString(36)}`,
        name: input.name,
        countryCode: country,
        cityId: input.cityCode,
        address: input.address,
        currency: currencyOf[country],
      }
      branches.push(record)
      return new Reply(201, branchView(record))
    }
  }

  const assign = (room: Room, input: CatalogueRoomInput) =>
    Object.assign(room, {
      name: input.name,
      description: input.description ?? '',
      type: input.roomType,
      count: input.listedQuantity,
      maxGuests: input.maxGuests,
      nightlyPrice: input.nightlyPrice,
      currency: input.currency,
      amenities: input.amenities,
      discountPackageId: input.policyId,
      onPartnerSites: input.sharedOnPartnerSites,
    })
  const refuseRoom = (input: CatalogueRoomInput, previous: string | null) => {
    if (input.currency !== currencyOf[country])
      return new Reply(400, { message: 'Price currency must match the branch country.' })
    if (
      input.policyId &&
      input.policyId !== previous &&
      !discountPolicies.some(
        (p) =>
          p.policyId === input.policyId &&
          p.countryCode === country &&
          p.active &&
          (!p.startsOn || p.startsOn <= new Date().toISOString().slice(0, 10)),
      )
    )
      return new Reply(409, { message: 'Policy is unavailable.' })
    return null
  }

  if (what === 'branches' && id) {
    const record = mine.find((b) => b.id === id)
    if (!record) return catalogueMissing()
    const own = rooms.filter((r) => r.branchId === record.id)
    if (!inside && method === 'GET') return new Reply(200, branchView(record))
    if (!inside && method === 'PUT') {
      const input = body as { name: string; address: string; cityCode: string }
      Object.assign(record, { name: input.name, cityId: input.cityCode, address: input.address })
      own.forEach((r) => (r.branchName = input.name))
      return new Reply(200, branchView(record))
    }
    if (inside === 'rooms' && method === 'GET')
      return new Reply(200, [...own].sort(byName).map(roomView))
    if (inside === 'rooms' && method === 'POST') {
      const input = body as CatalogueRoomInput
      const refusal = refuseRoom(input, null)
      if (refusal) return refusal
      const room = assign(
        {
          id: `rm-${slug(input.name)}-${Date.now().toString(36)}`,
          branchId: record.id,
          currency: record.currency,
          photos: [] as Room['photos'],
        } as Room,
        input,
      )
      rooms.push({ ...room, branchName: record.name })
      return new Reply(201, roomView(room))
    }
  }

  // Discount packages, with the service's refusals.
  if (what === 'policies') {
    const own = discountPolicies.filter((p) => p.countryCode === country)
    const view = (policy: PolicyRecord): Policy => ({ ...policy, countryCode: undefined }) as Policy
    const input = body as Omit<Policy, 'policyId' | 'createdAt' | 'endedAt'>
    if (!id && method === 'GET')
      return new Reply(
        200,
        [...own].sort((a, b) => a.packageName.localeCompare(b.packageName)).map(view),
      )
    const nameTaken = () =>
      input.active &&
      own.some(
        (p) =>
          p.policyId !== id &&
          p.active &&
          p.packageName.toLowerCase() === input.packageName.toLowerCase(),
      )
    const refuseName = () =>
      new Reply(409, {
        message: 'Another package has this name.',
        errors: [{ field: 'packageName', message: 'Another package has this name.' }],
      })
    if (!id && method === 'POST') {
      const refusal = incomplete()
      if (refusal) return refusal
      if (nameTaken()) return refuseName()
      const record: PolicyRecord = {
        ...input,
        countryCode: country,
        policyId: `dp-${slug(input.packageName)}-${Date.now().toString(36)}`,
        createdAt: new Date().toISOString(),
      }
      discountPolicies.push(record)
      keepDiscounts()
      return new Reply(201, view(record))
    }
    const record = own.find((p) => p.policyId === id)
    if (!record) return catalogueMissing()
    if (method === 'GET') return new Reply(200, view(record))
    if (method === 'PUT' && !record.active)
      return new Reply(409, { message: 'This discount package has ended.' })
    if (method === 'PUT' && inside === 'rooms') {
      const { roomIds, expectedPolicies } = body as {
        roomIds: string[]
        expectedPolicies?: Record<string, string | null>
      }
      const inCountry = rooms.filter((r) => countryOfRoom(r.branchId) === country)
      if (!roomIds.every((roomId) => inCountry.some((r) => r.id === roomId)))
        return catalogueMissing()
      if (
        expectedPolicies &&
        inCountry.some(
          (room) =>
            roomIds.includes(room.id) && expectedPolicies[room.id] !== room.discountPackageId,
        )
      ) {
        return new Reply(409, {
          message: 'Room assignments changed. Review the current packages and confirm again.',
          errors: [{ field: 'expectedPolicies', message: 'Room assignments changed.' }],
        })
      }
      for (const room of inCountry)
        if (roomIds.includes(room.id)) room.discountPackageId = record.policyId
        else if (room.discountPackageId === record.policyId) room.discountPackageId = null
      keepDiscounts()
      return new Reply(204)
    }
    if (method === 'PUT') {
      if (nameTaken()) return refuseName()
      Object.assign(record, input, {
        endedAt: input.active ? undefined : (record.endedAt ?? new Date().toISOString()),
      })
      keepDiscounts()
      return new Reply(200, view(record))
    }
  }

  if (what === 'rooms' && id === 'archived' && method === 'GET')
    return new Reply(
      200,
      archivedRooms
        .filter((r) => countryOfRoom(r.branchId) === country)
        .sort((a, b) => b.archivedAt.localeCompare(a.archivedAt))
        .map((r) => ({
          roomId: r.id,
          name: r.name,
          branchId: r.branchId,
          branchName: r.branchName,
          listedQuantity: r.count,
          coverPhoto: r.coverPhotoUrl,
          archivedAt: r.archivedAt,
        })),
    )

  if (what === 'rooms' && id && !inside) {
    const index = rooms.findIndex((r) => r.id === id && countryOfRoom(r.branchId) === country)
    if (index < 0) return catalogueMissing()
    const room = rooms[index]
    if (method === 'GET') return new Reply(200, roomView(room))
    if (method === 'PUT') {
      const input = body as CatalogueRoomInput
      const refusal = refuseRoom(input, room.discountPackageId)
      if (refusal) return refusal
      return new Reply(200, roomView(assign(room, input)))
    }
    if (method === 'DELETE') {
      // Agreed in the contract; the real service checks it once the booking service is there.
      if (pendingFor(room.branchId, room.name))
        return new Reply(409, { message: 'This room has pending bookings.' })
      rooms.splice(index, 1)
      archivedRooms.push({
        id: room.id,
        name: room.name,
        branchId: room.branchId,
        branchName: room.branchName,
        count: room.count,
        coverPhotoUrl: room.photos[0]?.url ?? null,
        archivedAt: new Date().toISOString(),
      })
      return new Reply(204)
    }
  }
  return new Reply(404, { message: `No sample answer for ${method} ${path}` })
}

// ---- Partner network (W-10, W-11) ----
// Paying leaves the app for the payment page and comes back with a full page load, which would reset
// in-memory data, so this part lives in sessionStorage.

const DAY = 86_400_000
const PARTNER_KEY = 'mock-partner-network'
const FEE = 200
// Stripe takes a moment to confirm; the return page shows "Confirming your payment" meanwhile.
const CONFIRM_MS = 2500

interface PartnerState {
  startedAt: string | null
  endsAt: string | null
  payments: PartnerPayment[]
  checkouts: Record<string, { status: CheckoutStatus | 'OPEN'; paidAt?: number }>
}

/** Midday UTC, so a date never moves a day in Tokyo or Seoul. */
const midday = (ms: number) => {
  const d = new Date(ms)
  d.setUTCHours(12, 0, 0, 0)
  return d.toISOString()
}
const yearAfter = (start: string) => {
  const d = new Date(start)
  d.setUTCFullYear(d.getUTCFullYear() + 1)
  return midday(d.getTime() - DAY)
}

function payment(start: string): PartnerPayment {
  return {
    id: `pay-${start.slice(0, 10)}`,
    paidAt: midday(Date.parse(start) - 2 * DAY),
    periodStart: start,
    periodEnd: yearAfter(start),
    amount: FEE,
    currency: 'USD',
    status: 'PAID',
    // Stands in for Stripe's receipt page; the details ride in the address because a new tab has its own storage.
    receiptUrl: `/dev/receipt?${new URLSearchParams({ paid: midday(Date.parse(start) - 2 * DAY), from: start, to: yearAfter(start), amount: String(FEE) })}`,
  }
}

function seedPartner(): PartnerState {
  const kind = sessionStorage.getItem('mock-partner-start') ?? 'ending'
  if (kind === 'none') return { startedAt: null, endsAt: null, payments: [], checkouts: {} }
  const endsIn = { ending: 12, active: 200, expired: -20 }[kind] ?? 12
  const endsAt = midday(Date.now() + endsIn * DAY)
  const thisYear = midday(Date.parse(endsAt) - 364 * DAY)
  const lastYear = midday(Date.parse(thisYear) - 365 * DAY)
  return {
    startedAt: lastYear,
    endsAt,
    payments: [payment(thisYear), payment(lastYear)],
    checkouts: {},
  }
}

function loadPartner(): PartnerState {
  const raw = sessionStorage.getItem(PARTNER_KEY)
  return raw ? (JSON.parse(raw) as PartnerState) : seedPartner()
}
const savePartner = (state: PartnerState) =>
  sessionStorage.setItem(PARTNER_KEY, JSON.stringify(state))

const isActive = (state: PartnerState) =>
  Boolean(state.endsAt && Date.parse(state.endsAt) + DAY > Date.now())

/** A confirmed payment adds a year: from the old end when still active (no lost days), else from today. */
function settle(state: PartnerState, sessionId: string) {
  const checkout = state.checkouts[sessionId]
  if (checkout.status !== 'PENDING' || Date.now() - (checkout.paidAt ?? 0) < CONFIRM_MS) return
  const start =
    isActive(state) && state.endsAt ? midday(Date.parse(state.endsAt) + DAY) : midday(Date.now())
  if (!isActive(state)) state.startedAt = start
  state.endsAt = yearAfter(start)
  const paid = payment(start)
  state.payments.unshift({
    ...paid,
    id: `pay-${sessionId}`,
    paidAt: midday(Date.now()),
    receiptUrl: paid.receiptUrl!.replace(
      /paid=[^&]+/,
      `paid=${encodeURIComponent(midday(Date.now()))}`,
    ),
  })
  checkout.status = 'PAID'
}

function partnerView(state: PartnerState): PartnerNetwork {
  const active = isActive(state)
  const pending = Object.values(state.checkouts).some((c) => c.status === 'PENDING')
  return {
    status: pending ? 'PROCESSING' : active ? 'ACTIVE' : state.endsAt ? 'EXPIRED' : 'NONE',
    active,
    startedAt: state.startedAt,
    endsAt: state.endsAt,
    annualFee: FEE,
    currency: 'USD',
    renewFrom: active && state.endsAt ? midday(Date.parse(state.endsAt) - 30 * DAY) : null,
  }
}

function partnerRoutes(method: string, path: string): Reply | null {
  const state = loadPartner()
  for (const id of Object.keys(state.checkouts)) settle(state, id)
  const reply = (status: number, body?: unknown) => {
    savePartner(state)
    return new Reply(status, body)
  }

  if (method === 'GET' && path === '/subscriptions/partner-network')
    return reply(200, partnerView(state))
  if (method === 'GET' && path === '/subscriptions/partner-network/payments')
    return reply(200, state.payments)

  if (method === 'POST' && path === '/subscriptions/partner-network/checkout') {
    if (Object.values(state.checkouts).some((c) => c.status === 'PENDING'))
      return reply(409, { message: 'Your last payment is still being confirmed.' })
    const { renewFrom } = partnerView(state)
    if (renewFrom && Date.parse(renewFrom) > Date.now())
      return reply(409, { message: `You can renew from ${formatDate(renewFrom)}.` })
    const id = `cs_sample_${Date.now().toString(36)}`
    state.checkouts[id] = { status: 'OPEN' }
    return reply(200, { checkoutUrl: `/dev/checkout?session=${id}` })
  }

  const result = path.match(/^\/subscriptions\/checkouts\/([^/]+)$/)
  if (method === 'GET' && result) {
    const checkout = state.checkouts[decodeURIComponent(result[1])]
    if (!checkout) return reply(404, { message: 'Payment not found' })
    const status = checkout.status === 'OPEN' ? 'CANCELLED' : checkout.status
    return reply(200, {
      status,
      amount: FEE,
      currency: 'USD',
      validUntil: status === 'PAID' ? state.endsAt : null,
    })
  }

  // The sample payment page's Pay button (dev only).
  const pay = path.match(/^\/dev-checkout\/([^/]+)\/pay$/)
  if (method === 'POST' && pay) {
    const checkout = state.checkouts[decodeURIComponent(pay[1])]
    if (!checkout) return reply(404, { message: 'Payment not found' })
    checkout.status = 'PENDING'
    checkout.paidAt = Date.now()
    return reply(204)
  }
  return null
}

// ---- Google sign-in (F-05). /dev/google makes tickets: mock-known-…, mock-new-…, mock-noemail-… ----
// Kept in sessionStorage, so a used ticket stays used after a reload (as in the account service).
const usedTickets = {
  list: (): string[] => JSON.parse(sessionStorage.getItem('mock-sso-used') ?? '[]'),
  has: (ticket: string) => usedTickets.list().includes(ticket),
  add: (ticket: string) =>
    sessionStorage.setItem('mock-sso-used', JSON.stringify([...usedTickets.list(), ticket])),
}
// As the account service answers (PR #89 `f5ad317`): the refresh token is an httpOnly cookie, never in the
// body. Here SESSION_KEY in sessionStorage stands in for that cookie.
const ssoTokens = () => ({
  accessToken: 'mock-token',
  tokenType: 'Bearer',
  accessTokenExpiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
})

function ssoExchange(body: unknown): Reply {
  const { ticket } = body as { ticket: string }
  if (usedTickets.has(ticket)) return new Reply(401, { detail: 'Invalid credentials' })
  if (ticket.startsWith('mock-known-')) {
    usedTickets.add(ticket)
    sessionStorage.setItem(SESSION_KEY, '1')
    return new Reply(200, { status: 'AUTHENTICATED', tokens: ssoTokens() })
  }
  const noEmail = ticket.startsWith('mock-noemail-')
  if (!noEmail && !ticket.startsWith('mock-new-'))
    return new Reply(401, { detail: 'Invalid credentials' })
  return new Reply(200, {
    status: 'REGISTRATION_REQUIRED',
    ticket,
    missingFields: [
      ...(noEmail ? ['email'] : []),
      'phone',
      'countryCode',
      'companyName',
      'address',
    ],
    email: noEmail ? null : 'aiko.tanaka@gmail.com',
    name: 'Aiko Tanaka',
    provider: 'google',
  })
}

function ssoRegister(body: unknown): Reply {
  const r = body as {
    ticket: string
    email?: string
    phone: string
    countryCode: string
    companyName: string
    address: string
  }
  const known = r.ticket.startsWith('mock-new-') || r.ticket.startsWith('mock-noemail-')
  if (!known || usedTickets.has(r.ticket)) return new Reply(401, { detail: 'Invalid credentials' })
  if (!/^\+[1-9][0-9]{1,14}$/.test(r.phone))
    return new Reply(400, {
      detail: 'Invalid request',
      errors: [{ field: 'phone', message: 'Invalid value' }],
    })
  if (r.phone === '+819000000000')
    return new Reply(409, { detail: 'Registration could not be completed' })
  usedTickets.add(r.ticket)
  Object.assign(profile, {
    id: 'prov-google-new',
    companyName: r.companyName,
    category: null,
    email: r.email ?? 'aiko.tanaka@gmail.com',
    phone: r.phone,
    address: r.address,
    countryCode: r.countryCode,
    logoUrl: null,
    authMethod: 'SSO',
  })
  sessionStorage.setItem(SESSION_KEY, '1')
  return new Reply(200, ssoTokens())
}

// ---- Room search (W-12, W-13) ----
// Other providers are made up from the lists below; Sakura Stay Co. is the signed-in provider, with its own rooms.
// Osaka has more than one page of results. Gangneung has none. An unknown city answers ERR_INVALID_LOCATION.
// sessionStorage.setItem('mock-search-partial', '1') marks the results as partial (a shard didn't answer).

interface SearchRoomSeed {
  id: string
  name: string
  type: Room['type']
  count: number
  maxGuests: number
  branchAddress: string
  price: number
  amenities: Room['amenities']
  photos: { url: string; description: string }[]
}

interface SearchProvider {
  id: string
  name: string
  category: ProviderCategory
  cityId: string
  countryCode: CountryCode
  logoUrl: string | null
  rooms: SearchRoomSeed[]
  ratings: ProviderRatings
}

const otherProviders: Record<string, string[]> = {
  'JP-OSA': [
    'Kansai Stays',
    'Tenma House',
    'Dotonbori Inn',
    'Umeda Garden Hotel',
    'Shinsekai Hostel',
    'Nakazakicho Homestay',
    'Osaka Bay Resort',
    'Tsuruhashi Guesthouse',
    'Kitahama Riverside',
    'Abeno Sky Hotel',
    'Horie Loft Stay',
    'Tennoji Family Rooms',
    'Shinsaibashi Capsule',
    'Minoo Onsen Resort',
    'Fukushima Corner Inn',
  ],
  'JP-TYO': ['Tokyo Lotus Homestay', 'Asakusa Lantern Inn', 'Shibuya Micro Hotel', 'Yanaka House'],
  'JP-KYO': ['Gion Machiya Stay', 'Arashiyama Riverside Resort', 'Kyoto Station Hostel'],
  'JP-SPK': ['Snow Lantern Lodge', 'Odori Park Hotel'],
  'JP-FUK': ['Hakata Yatai Inn', 'Tenjin Central Hotel'],
  'JP-BPR': ['Kokusai Street Guesthouse'],
  'KR-SEL': ['Bukchon Hanok Stay', 'Hongdae Backpackers', 'Myeongdong Plaza Hotel', 'Seongsu Loft'],
  'KR-PUS': ['Haeundae Wave Resort', 'Gamcheon Homestay'],
  'KR-CJU': ['Jeju Stone House', 'Hallasan View Resort'],
  'KR-ICN': ['Songdo Airport Hotel'],
  'KR-AMC': ['Silla Hanok Inn'],
}

const searchCategories: ProviderCategory[] = ['HOMESTAY', 'HOTEL', 'MOTEL_HOSTEL', 'RESORT']

/** A made-up provider's category follows its name where the name says it ("… Hostel", "… Resort"). */
function categoryFromName(name: string): ProviderCategory | undefined {
  if (/hostel|capsule|backpackers|guesthouse/i.test(name)) return 'MOTEL_HOSTEL'
  if (/resort|onsen|lodge/i.test(name)) return 'RESORT'
  if (/homestay|house|hanok|machiya|stays?\b|loft/i.test(name)) return 'HOMESTAY'
  if (/hotel|inn\b/i.test(name)) return 'HOTEL'
  return undefined
}
const roomPhotos = [room1, room2, room3]
const seededFrom = (text: string) => [...text].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7)
const roundTo = (n: number, step: number) => Math.round(n / step) * step

const logoColours = ['#8a5a00', '#1f6f5c', '#7a2e4f', '#2f4f8a', '#5b4a8a', '#8a3b1f']

/** A made-up logo: the name's first letters on a coloured tile, so cards with and without logos both show. */
function sampleLogo(name: string, seed: number) {
  const letters = name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
  const colour = logoColours[seed % logoColours.length]
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" fill="${colour}"/><circle cx="48" cy="40" r="20" fill="none" stroke="#fff" stroke-width="4" opacity=".55"/><text x="48" y="80" font-family="Georgia,serif" font-size="22" font-weight="700" fill="#fff" text-anchor="middle">${letters}</text></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

// What guests wrote about Sakura Stay Co. One review has only stars.
const COMMENTS_PER_PAGE = 3
const sampleComments = [
  'Spotless room and the staff helped us book a day trip.',
  null,
  'Quiet at night, a short walk to the station.',
  'Check-in was quick; the kitchen was handy for a longer stay.',
  'Lovely garden view. We would stay again.',
]

/** sessionStorage 'mock-ratings-down' = '1': the ratings and comments can't be read, the rooms still can. */
const ratingsDown = () => sessionStorage.getItem('mock-ratings-down') === '1'

function ratingsFor(seed: number, count: number): ProviderRatings {
  if (seed % 5 === 0)
    return { overall: null, count: 0, service: null, friendliness: null, room: null }
  const around = (shift: number) => Math.round((3.8 + ((seed >>> shift) % 12) / 10) * 10) / 10
  return {
    overall: around(1),
    count,
    service: around(3),
    friendliness: around(5),
    room: around(7),
  }
}

/** A made-up street address in the style of the country (one branch per made-up provider). */
function madeUpAddress(seed: number, countryCode: CountryCode) {
  return countryCode === 'JP'
    ? `${1 + (seed % 5)}-${1 + ((seed >>> 3) % 20)}-${1 + ((seed >>> 6) % 9)} ${['Chuo-ku', 'Kita-ku', 'Naniwa-ku', 'Nishi-ku'][seed % 4]}`
    : `${10 + ((seed >>> 2) % 290)} ${['Jong-ro', 'Sejong-daero', 'Jungang-ro', 'Haean-ro'][seed % 4]}`
}

function madeUpProvider(name: string, cityId: string, countryCode: CountryCode): SearchProvider {
  const seed = seededFrom(name)
  const category = categoryFromName(name) ?? searchCategories[seed % searchCategories.length]
  const rate = countryCode === 'KR' ? 9 : 1
  const allAmenities: Room['amenities'] = [
    'FREE_WIFI',
    'KITCHEN',
    'WASHING_MACHINE',
    'PETS_ALLOWED',
  ]
  const types = ['DOUBLE_BED', 'SINGLE_TWIN_BED', 'BUNK_BED'] as const
  const roomCount = 1 + (seed % 3)
  const rooms = Array.from({ length: roomCount }, (_, i) => {
    const type = types[(seed + i) % types.length]
    const label = {
      DOUBLE_BED: 'Double room',
      SINGLE_TWIN_BED: 'Twin room',
      BUNK_BED: 'Bunk room',
    }[type]
    const photoCount = (seed + i) % 4
    return {
      id: `rm-${slug(name)}-${i}`,
      name: i === 0 ? `Garden ${label.toLowerCase()}` : label,
      type,
      count: 2 + ((seed >>> i) % 8),
      branchAddress: madeUpAddress(seed, countryCode),
      maxGuests: { DOUBLE_BED: 2, SINGLE_TWIN_BED: 2, BUNK_BED: 4 }[type],
      price: roundTo((type === 'BUNK_BED' ? 4200 : 7200 + (seed % 9) * 1100) * rate, 100),
      amenities: allAmenities.filter((_, a) => ((seed >>> (a + i)) & 1) === 1 || a === 0),
      photos: Array.from({ length: photoCount }, (_, p) => ({
        url: roomPhotos[(i + p) % 3],
        description: '',
      })),
    }
  })
  const reviews = 3 + (seed % 140)
  return {
    id: `prv-${slug(name)}`,
    name,
    category,
    cityId,
    countryCode,
    logoUrl: seed % 2 === 0 ? sampleLogo(name, seed) : null,
    rooms,
    ratings: ratingsFor(seed, reviews),
  }
}

/** Sakura Stay Co. in each city it has a branch: its real rooms, as customers see them. */
function ownProviders(): SearchProvider[] {
  return branches.map((branch) => ({
    id: profile.id,
    name: profile.companyName,
    category: profile.category ?? 'HOTEL',
    cityId: branch.cityId,
    countryCode: branch.countryCode,
    logoUrl: profile.logoUrl,
    rooms: rooms
      .filter((room) => room.branchId === branch.id)
      .map((room) => ({
        id: room.id,
        name: room.name,
        type: room.type,
        count: room.count,
        maxGuests: room.maxGuests,
        branchAddress: branch.address,
        price: room.nightlyPrice,
        amenities: room.amenities,
        photos: room.photos.map(({ url, description }) => ({ url, description })),
      })),
    ratings: { overall: 4.4, count: 128, service: 4.5, friendliness: 4.6, room: 4.2 },
  }))
}

function searchProviders(): SearchProvider[] {
  const others = Object.entries(otherProviders).flatMap(([cityId, names]) => {
    const countryCode: CountryCode = cities.JP.some((c) => c.id === cityId) ? 'JP' : 'KR'
    return names.map((name) => madeUpProvider(name, cityId, countryCode))
  })
  return [...ownProviders(), ...others]
}

/** Rooms free on one night: a steady made-up number, so the same search gives the same answer. */
function freeOn(room: SearchRoomSeed, night: string) {
  const seed = seededFrom(room.id + night)
  // About one night in twenty a room is fully booked.
  return seed % 20 === 0 ? 0 : room.count - ((seed % 3) % room.count)
}

/** Rooms free for the whole stay: the fewest free on any night from check-in to the night before check-out. */
function freeFor(room: SearchRoomSeed, checkIn: string, checkOut: string) {
  const nights: string[] = []
  const day = new Date(`${checkIn}T00:00:00Z`)
  const end = checkOut ? new Date(`${checkOut}T00:00:00Z`) : new Date(day.getTime() + 864e5)
  while (day < end && nights.length < 60) {
    nights.push(day.toISOString().slice(0, 10))
    day.setUTCDate(day.getUTCDate() + 1)
  }
  if (nights.length === 0) nights.push(checkIn)
  return Math.min(...nights.map((night) => freeOn(room, night)))
}

/**
 * Can the stay fit? The chosen number of free rooms, taking the biggest first, must hold every guest
 * (ERD max_guests_per_unit; SRS: rooms <= adults + children, checked by the form).
 */
function fitsStay(provider: SearchProvider, stay: Stay) {
  const free = provider.rooms.flatMap((room) =>
    Array<number>(freeFor(room, stay.checkIn, stay.checkOut)).fill(room.maxGuests),
  )
  if (free.length < stay.rooms) return false
  const beds = free.sort((a, b) => b - a).slice(0, stay.rooms)
  return beds.reduce((sum, guests) => sum + guests, 0) >= stay.adults + stay.children
}

const stayFrom = (params: URLSearchParams): Stay => ({
  checkIn: params.get('checkIn') ?? '',
  checkOut: params.get('checkOut') ?? '',
  adults: Number(params.get('adults') ?? 1),
  children: Number(params.get('children') ?? 0),
  rooms: Number(params.get('rooms') ?? 1),
})

const flat = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')

const typeWords: Record<Room['type'], string> = {
  DOUBLE_BED: 'double bed',
  BUNK_BED: 'bunk bed',
  SINGLE_TWIN_BED: 'single bed twin beds',
}
const amenityWords: Record<Room['amenities'][number], string> = {
  FREE_WIFI: 'free wifi',
  KITCHEN: 'kitchen',
  WASHING_MACHINE: 'washing machine',
  PETS_ALLOWED: 'pets allowed',
  PRIVATE_BATHROOM: 'private bathroom',
  AIR_CONDITIONING: 'air conditioning',
  DISABLED_FACILITIES: 'disabled facilities',
}

/**
 * How many of the term's words and chosen filter values the provider matches. Any one is enough (OR,
 * PP-SEARCH-M01); results are sorted by this count, so providers matching everything come first (F40).
 * Null when nothing was asked for.
 */
function matchScore(provider: SearchProvider, params: URLSearchParams): number | null {
  const words = (params.get('q') ?? '').split(/\s+/).map(flat).filter(Boolean)
  const listOf = (key: string) => (params.get(key) ?? '').split(',').filter(Boolean)
  const wanted = {
    categories: listOf('categories'),
    roomTypes: listOf('roomTypes'),
    amenities: listOf('amenities'),
  }
  if (
    words.length + wanted.categories.length + wanted.roomTypes.length + wanted.amenities.length ===
    0
  )
    return null
  const types = provider.rooms.map((r) => r.type)
  const amenities = provider.rooms.flatMap((r) => r.amenities)
  const text = flat(
    [
      provider.name,
      provider.category.replace('_', ' '),
      ...types.map((t) => typeWords[t]),
      ...amenities.map((a) => amenityWords[a]),
    ].join(' '),
  )
  return (
    words.filter((word) => text.includes(word)).length +
    (wanted.categories.includes(provider.category) ? 1 : 0) +
    wanted.roomTypes.filter((t) => types.some((type) => type === t)).length +
    wanted.amenities.filter((a) => amenities.includes(a as Room['amenities'][number])).length
  )
}

function searchResult(provider: SearchProvider, stay: Stay): SearchResult {
  const city = cityById(provider.cityId)
  return {
    providerId: provider.id,
    providerName: provider.name,
    category: provider.category,
    logoUrl: provider.logoUrl,
    city: city?.name ?? '',
    countryCode: provider.countryCode,
    roomTypes: [...new Set(provider.rooms.map((r) => r.type))],
    amenities: [...new Set(provider.rooms.flatMap((r) => r.amenities))],
    roomsFree: provider.rooms.reduce(
      (sum, room) => sum + freeFor(room, stay.checkIn, stay.checkOut),
      0,
    ),
    fromPrice: Math.min(...provider.rooms.map((r) => r.price)),
    currency: currencyOf[provider.countryCode],
  }
}

function searchRoutes(method: string, path: string, params: URLSearchParams): Reply | null {
  if (method !== 'GET') return null
  const stay = stayFrom(params)

  if (path === '/search/rooms') {
    const cityId = params.get('city') ?? ''
    const city = cityById(cityId)
    const country = params.get('country')
    if (!city || !cities[country as CountryCode]?.some((c) => c.id === cityId))
      return new Reply(400, {
        errorCode: 'ERR_INVALID_LOCATION',
        detail: 'Market code does not belong to the requested country.',
      })
    const found = searchProviders()
      .filter((p) => p.cityId === cityId && p.rooms.length > 0 && fitsStay(p, stay))
      .map((p) => ({ provider: p, score: matchScore(p, params) }))
      .filter(({ score }) => score === null || score > 0)
      .map(({ provider, score }) => ({ result: searchResult(provider, stay), score: score ?? 0 }))
      // Best matches first, then the cheaper one.
      .sort((a, b) => b.score - a.score || a.result.fromPrice - b.result.fromPrice)
      .map(({ result }) => result)
    const limit = Number(params.get('limit') ?? 10)
    const start = Number(params.get('cursor') ?? 0)
    const next = start + limit < found.length ? String(start + limit) : null
    return new Reply(200, {
      items: found.slice(start, start + limit),
      nextCursor: next,
      partial: sessionStorage.getItem('mock-search-partial') === '1' && start === 0,
    })
  }

  if (path === '/search/ratings') {
    if (ratingsDown()) return new Reply(503, { detail: 'Partner feedback unavailable.' })
    const all = searchProviders()
    return new Reply(
      200,
      (params.get('providerIds') ?? '').split(',').map((id) => {
        const ratings = all.find((p) => p.id === id)?.ratings
        if (!ratings || (id === profile.id && id !== demoProfile.id)) {
          return { providerId: id, overallRating: null, overallRatingCount: 0, subcategories: [] }
        }
        const { overall, count, service, friendliness, room } = ratings
        const scores = { SERVICE: service, FRIENDLINESS: friendliness, ROOM: room }
        return {
          providerId: id,
          overallRating: overall,
          overallRatingCount: count,
          subcategories: Object.entries(scores).map(([category, averageScore]) => ({
            category,
            averageScore,
            ratingCount: count,
            ...(id === profile.id && category === 'SERVICE'
              ? {
                  presetOptions: [
                    {
                      starGroup: '1_2_STARS',
                      optionCode: 'SLOW',
                      label: 'Slow service',
                      selectionCount: 1,
                      percentage: 25,
                    },
                    {
                      starGroup: '3_STARS',
                      optionCode: 'ADEQUATE',
                      label: 'Adequate service',
                      selectionCount: 2,
                      percentage: 40,
                    },
                    {
                      starGroup: '4_5_STARS',
                      optionCode: 'ATTENTIVE',
                      label: 'Attentive staff',
                      selectionCount: 8,
                      percentage: 80,
                    },
                  ],
                }
              : {}),
          })),
        }
      }),
    )
  }

  const about = path.match(/^\/search\/providers\/([^/]+)\/comments$/)
  if (about) {
    if (decodeURIComponent(about[1]) !== profile.id) return new Reply(403)
    if (ratingsDown()) return new Reply(503, { detail: 'Partner feedback unavailable.' })
    if (profile.id !== demoProfile.id)
      return new Reply(200, { status: 'OK', items: [], nextCursor: null })
    const start = Number(params.get('cursor') ?? 0)
    const next = start + COMMENTS_PER_PAGE
    return new Reply(200, {
      status: 'OK',
      items: sampleComments.slice(start, next).map((comment, i) => ({
        comment,
        createdAt: hoursAgo(24 * (3 + (start + i) * 11)),
      })),
      nextCursor: next < sampleComments.length ? String(next) : null,
    })
  }

  const one = path.match(/^\/search\/providers\/([^/]+)$/)
  if (one) {
    const id = decodeURIComponent(one[1])
    // Sakura Stay Co. has a result per city; W-13 shows its rooms in the city searched.
    const records = searchProviders().filter((p) => p.id === id)
    if (records.length === 0) return new Reply(404, { detail: 'Provider not found' })
    const first = records.find((p) => p.cityId === params.get('city')) ?? records[0]
    const reply: ProviderRooms = {
      providerId: first.id,
      providerName: first.name,
      category: first.category,
      logoUrl: first.logoUrl,
      city: cityById(first.cityId)?.name ?? '',
      countryCode: first.countryCode,
      rooms: first.rooms.map((room) => ({
        id: room.id,
        name: room.name,
        type: room.type,
        amenities: room.amenities,
        freeCount: freeFor(room, stay.checkIn, stay.checkOut),
        totalCount: room.count,
        nightlyPrice: room.price,
        currency: currencyOf[first.countryCode],
        photos: room.photos,
        branchAddress: room.branchAddress,
      })),
    }
    return new Reply(200, reply)
  }
  return null
}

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

// Addresses the real services answer, e.g. "/auth,/providers/me".
const live = (import.meta.env.VITE_LIVE_API ?? '').split(',').filter(Boolean) as string[]
const isLive = (path: string) =>
  live.some((start) => path === start || path.startsWith(`${start}/`))

function registrationRoute(method: string, path: string, body: unknown): Reply | undefined {
  if (method !== 'POST') return
  if (path === urls.auth.register) {
    const request = body as RegistrationRequest
    const email = request.email.trim().toLowerCase()
    if ([DEMO_EMAIL, profile.email, registeredUser?.profile.email].includes(email)) {
      return new Reply(409, {
        errors: [{ field: 'email', message: 'An account already uses this email.' }],
      })
    }
    if ([DEMO_PHONE, profile.phone, registeredUser?.profile.phone].includes(request.phone)) {
      return new Reply(409, {
        errors: [{ field: 'phone', message: 'An account already uses this phone number.' }],
      })
    }
    registeredUser = {
      profile: {
        id: 'prov-local-new',
        companyName: request.companyName,
        address: request.address,
        countryCode: request.countryCode,
        email,
        phone: request.phone,
        category: null,
        logoUrl: null,
        authMethod: 'LOCAL',
      },
      password: request.password,
      active: false,
    }
    const previewToken = crypto.randomUUID()
    activations.set(previewToken, { email, expiresAt: Date.now() + 24 * 60 * 60_000 })
    return new Reply(200, { status: 'ACTIVATION_REQUIRED', previewToken })
  }
  if (path === urls.auth.resendActivation)
    return new Reply(200, { status: 'ACTIVATION_EMAIL_SENT' })
  if (path === urls.auth.activation) {
    const { activationToken } = body as { activationToken: string }
    const activation = activations.get(activationToken)
    if (activationToken === 'expired-sample' || (activation && Date.now() >= activation.expiresAt))
      return new Reply(410, { message: 'Activation link expired' })
    if (!activation || !registeredUser || registeredUser.profile.email !== activation.email)
      return new Reply(404, { message: 'Invalid activation link' })
    activations.delete(activationToken)
    registeredUser.active = true
    return new Reply(204)
  }
}

function route(method: string, path: string, params: URLSearchParams, body: unknown): Reply {
  const registration = registrationRoute(method, path, body)
  if (registration) return registration
  // With real sign-in, the account service keeps the session; the app asks for sample data only when signed in.
  const signedIn = isLive('/auth') || sessionStorage.getItem(SESSION_KEY) === '1'
  // Tokens only, as the account service answers (PR #89); the app then asks /providers/me.
  const session = () => new Reply(200, ssoTokens())

  if (method === 'POST' && path === '/auth/login') {
    const { identifier, password } = body as { identifier: string; password: string }
    const user = registeredUser
    const account = identifier.toLowerCase()
    if (
      user &&
      [user.profile.email, user.profile.phone].includes(account) &&
      password === user.password
    ) {
      if (!user.active) return new Reply(403, { detail: 'Account activation required' })
      Object.assign(profile, user.profile)
    } else {
      const known = [
        DEMO_EMAIL,
        DEMO_PHONE,
        profile.phone,
        ...(profile.id === demoProfile.id ? [profile.email] : []),
      ].includes(account)
      if (!known || password !== demoPassword)
        return new Reply(401, { message: 'Wrong email or password' })
      if (profile.id !== demoProfile.id) Object.assign(profile, demoProfile)
    }
    sessionStorage.setItem(SESSION_KEY, '1')
    return session()
  }
  if (method === 'POST' && path === '/auth/refresh') return signedIn ? session() : new Reply(401)
  if (method === 'POST' && path === '/auth/logout') {
    // No refresh cookie: the service refuses (401); the app signs out on its side either way.
    if (!signedIn) return new Reply(401)
    sessionStorage.removeItem(SESSION_KEY)
    return new Reply(204)
  }
  if (method === 'GET' && path === '/auth/countries') return new Reply(200, countryList)
  if (method === 'POST' && path === '/auth/sso/exchange') return ssoExchange(body)
  if (method === 'POST' && path === '/auth/sso/register') return ssoRegister(body)
  if (!signedIn) return new Reply(401)

  if (path.startsWith('/catalogue/')) return withoutEmpty(catalogueRoutes(method, path, body))

  const bookingCountry = (booking: Booking) =>
    booking.countryCode ?? branches.find((branch) => branch.id === booking.branchId)?.countryCode
  const selectedCountry = params.get('country')
  const inCountry = (booking: Booking) =>
    !selectedCountry || bookingCountry(booking) === selectedCountry
  if (method === 'GET' && path === '/bookings/counts') {
    const branchId = params.get('branchId')
    const mine = bookings.filter(inCountry).filter((b) => !branchId || b.branchId === branchId)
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
    const from = params.get('from')
    const to = params.get('to')
    const sort = params.get('sort') ?? 'requested-desc'
    const key = (b: Booking) => (sort.startsWith('check-in') ? b.checkIn : b.createdAt)
    const direction = sort.endsWith('-asc') ? 1 : -1
    const rows = bookings
      .filter(inCountry)
      .filter((b) => (!from || b.checkIn >= from) && (!to || b.checkIn <= to))
      .filter((b) => inTab(b, tab))
      .filter((b) => !branchId || b.branchId === branchId)
      .filter((b) => !q || b.guestName.toLowerCase().includes(q) || b.id.toLowerCase().includes(q))
      .sort((a, b) => direction * (key(a).localeCompare(key(b)) || a.id.localeCompare(b.id)))
    const items = rows
      .slice(start, start + PAGE_SIZE)
      .map((b) => ({ ...b, countryCode: bookingCountry(b) }))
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
      booking.refundAmount = booking.totalPrice
      booking.refundUpdatedAt = booking.decidedAt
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

  // Room photos: the app's own guess until #131 uses the catalogue service's.
  const photosOf = path.match(/^\/branches\/([^/]+)\/rooms\/([^/]+)\/photos$/)
  if (photosOf) {
    const room = rooms.find((r) => r.id === decodeURIComponent(photosOf[2]))
    if (!room) return new Reply(404, { message: 'Room not found' })
    if (method === 'POST') {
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
    if (method === 'PUT') {
      const { photos: order } = body as { photos: { id: string; description: string }[] }
      room.photos = order.flatMap(({ id, description }) => {
        const found = room.photos.find((p) => p.id === id)
        return found ? [{ ...found, description }] : []
      })
      return new Reply(200, room.photos)
    }
  }

  if (path.startsWith('/search/')) {
    const reply = searchRoutes(method, path, params)
    if (reply) return reply
  }
  if (path.startsWith('/providers/me')) {
    const reply = profileRoutes(method, path, body)
    if (reply) return withoutEmpty(reply)
  }
  if (path.startsWith('/subscriptions') || path.startsWith('/dev-checkout')) {
    const reply = partnerRoutes(method, path)
    if (reply) return reply
  }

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
    const path = url.pathname.slice(API_BASE.length)
    if (isLive(path)) return realFetch(input, init)

    const method = (init?.method ?? 'GET').toUpperCase()
    const raw = init?.body
    const body = typeof raw === 'string' ? JSON.parse(raw) : raw
    // sessionStorage 'mock-latency' (ms) slows every answer, to look at loading states.
    const latency = Number(sessionStorage.getItem('mock-latency')) || LATENCY_MS
    await new Promise((resolve) => setTimeout(resolve, latency))

    // sessionStorage 'mock-down' (an address start) answers 503, as when a service or its breaker is down.
    const down = sessionStorage.getItem('mock-down')
    const reply =
      down && path.startsWith(down)
        ? new Reply(503, { detail: 'Service temporarily unavailable' })
        : route(method, path, url.searchParams, body)
    return reply.body === undefined || reply.status === 204
      ? new Response(null, { status: reply.status })
      : new Response(JSON.stringify(reply.body), {
          status: reply.status,
          // Errors with Spring's own type, as the real services send them.
          headers: {
            'Content-Type': reply.status >= 400 ? 'application/problem+json' : 'application/json',
          },
        })
  }
}

// Adds the sample bookings. A booking can only come from the Customer Portal, so this sends the same Kafka messages
// as the Customer Portal does, and makes the provider's decisions over HTTPS like the web app.
// Bookings that are already there are left alone, so it can run again, also after it was interrupted.
import { randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'

import {
  ask,
  call,
  compose,
  inDays,
  publish,
  readTopic,
  tokenOf,
  waitForServices,
} from './portal.mjs'
import { bookings, providers } from './seed/data.mjs'

let changed = 0
const did = (what) => {
  changed++
  console.log(`  + ${what}`)
}

async function api(email, path, options) {
  const answer = await call(path, { ...options, token: await tokenOf(email) })
  if (answer.status !== 200) throw new Error(`${path} answered ${answer.status}: ${answer.body}`)
  return answer.json()
}

/** The provider's bookings by guest name. */
async function bookingsOf(email) {
  const found = new Map()
  for (const tab of ['PENDING', 'CONFIRMED', 'CANCELLED', 'ARCHIVED']) {
    let cursor = null
    do {
      const page = await api(email, `/api/bookings?tab=${tab}${cursor ? `&cursor=${cursor}` : ''}`)
      for (const booking of page.items) found.set(booking.guestName, booking)
      cursor = page.nextCursor
    } while (cursor)
  }
  return found
}

/** Puts the current booking, if there is one, next to each sample. */
async function look() {
  const list = []
  for (const [email, samples] of Object.entries(bookings)) {
    const found = await bookingsOf(email)
    for (const sample of samples)
      list.push({ status: 'PENDING', ...sample, email, booking: found.get(sample.guest) })
  }
  return list
}

async function roomIds(email) {
  const ids = {}
  for (const country of Object.keys(providers.find((p) => p.email === email).countries)) {
    const base = `/api/catalogue/${country}/branches`
    for (const { branchId } of await api(email, base))
      for (const room of await api(email, `${base}/${branchId}/rooms`)) ids[room.name] = room.roomId
  }
  return ids
}

const byOrder = (body) => body.orderId
/** Every sample guest is a new customer, found again from the order. */
const customerOf = (orderId) => `sample-${orderId}`

/** Sends the orders and gives back the guests that have a booking now, with why the others don't. */
function create(orders) {
  const [booked, refused] = [new Set(), new Map()]
  ask('booking-create', orders, byOrder).forEach(({ bookingId, error }, i) => {
    const guest = orders[i].customerFullName
    if (!bookingId) return refused.set(guest, `${error?.errorCode} ${error?.message}`)
    booked.add(guest)
    did(`booking of ${guest}`)
  })
  return { booked, refused }
}

/**
 * Finishes the orders that an interrupted run already sent. Booking may not have read them yet, so the guest looks
 * missing, and a new order would become a second booking. Kafka still has the first one: sent again exactly as it
 * was, it gets the same booking, however often booking reads it. Gives back the samples that still need an order: a
 * refused one may be replaced.
 */
function finishEarlier(samples) {
  const guests = samples.map((sample) => sample.guest)
  const earlier = new Map()
  for (const { body } of readTopic('rs.cp.pp.booking-create.request'))
    if (body.customerId === customerOf(body.orderId) && guests.includes(body.customerFullName))
      earlier.set(body.orderId, body)
  if (!earlier.size) return samples
  console.log(`  ${earlier.size} bookings were sent before, sending the same ones again`)
  const { booked } = create([...earlier.values()])
  return samples.filter((sample) => !booked.has(sample.guest))
}

/** Asks for a price, "pays" it and creates the booking. */
async function add(samples) {
  const stays = []
  for (const email of new Set(samples.map((sample) => sample.email))) {
    const { id: providerId } = await api(email, '/api/providers/me')
    const rooms = await roomIds(email)
    for (const sample of samples.filter((s) => s.email === email)) {
      const { guest, room, from, nights, adults, children = 0 } = sample
      if (!rooms[room])
        throw new Error(`No room "${room}" of ${email}. Add the other sample data first`)
      stays.push({
        guest,
        request: {
          originSquadId: 'SQUAD-10',
          orderId: randomUUID(),
          providerId,
          roomId: rooms[room],
          checkInDate: inDays(from),
          checkOutDate: inDays(from + nights),
          roomQuantity: sample.rooms ?? 1,
          adults,
          children,
          ...(sample.premium
            ? { membershipTier: 'PREMIUM', membershipValidUntil: `${inDays(365)}T00:00:00Z` }
            : { membershipTier: 'STANDARD' }),
        },
      })
    }
  }

  const quotes = ask(
    'booking-quote',
    stays.map((stay) => stay.request),
    byOrder,
  )
  // By the clock of the services, which refuse a payment from the future or from before the quote.
  const capturedAt = compose('exec', '-T', 'kafka', 'date', '-u', '+%FT%TZ')
  const orders = stays.map(({ guest, request }, i) => {
    const { status, quoteId, amountMinor, currency, error } = quotes[i]
    if (status !== 'QUOTED') throw new Error(`No price for ${guest}: ${error?.message}`)
    return {
      ...request,
      quoteId,
      customerId: customerOf(request.orderId),
      customerFullName: guest,
      payment: {
        paymentId: randomUUID(),
        status: 'CAPTURED',
        amountMinor,
        currency,
        providerReference: `pi_sample_${request.orderId}`,
        capturedAt,
      },
    }
  })
  const [refused] = create(orders).refused
  if (refused) throw new Error(`No booking for ${refused.join(': ')}`)
}

/** Approves or cancels, by whoever does that in the sample. */
async function decide(samples) {
  const [byGuest, byProvider] = [[], []]
  for (const sample of samples) (sample.by === 'CUSTOMER' ? byGuest : byProvider).push(sample)

  for (const { email, status, guest, reason, booking } of byProvider) {
    const action = status === 'CONFIRMED' ? 'approval' : 'cancellation'
    await api(email, `/api/bookings/${booking.id}/${action}`, {
      method: 'POST',
      ...(status === 'CANCELLED' && { json: { reason } }),
    })
    did(`${status.toLowerCase()}: ${guest}`)
  }

  if (!byGuest.length) return
  const orderOf = new Map(
    readTopic('rs.pp.cp.booking-create.reply').map(({ body }) => [body.bookingId, body.orderId]),
  )
  const requests = byGuest.map(({ guest, reason, booking }) => {
    const orderId = orderOf.get(booking.id)
    if (!orderId) throw new Error(`Kafka no longer has the order of ${guest}`)
    return {
      originSquadId: 'SQUAD-10',
      orderId,
      bookingId: booking.id,
      customerId: customerOf(orderId),
      cancelledBy: 'CUSTOMER',
      ...(reason && { reason }),
    }
  })
  ask('booking-cancel', requests, byOrder).forEach(({ decision, error }, i) => {
    if (decision !== 'ACCEPTED')
      throw new Error(`${byGuest[i].guest} can't cancel: ${error?.message}`)
    did(`cancelled by the guest: ${byGuest[i].guest}`)
  })
}

const paidAs = ({ status, payment }) =>
  payment === 'FAILED' ? 'FAILED' : status === 'CONFIRMED' ? 'RELEASED' : 'REFUNDED'
const unsettled = ({ status, payment, booking }) =>
  payment !== 'WAITING' &&
  booking.status === status &&
  ['HELD', 'REFUND_PENDING'].includes(booking.paymentStatus) &&
  status !== 'PENDING'

/** Reports that the money was paid out or given back, for the decisions that booking published. */
async function settle(samples) {
  const outcomes = new Map()
  for (let tries = 0; tries < 5 && samples.some((s) => !outcomes.has(s.booking.id)); tries++)
    for (const { body } of readTopic('rs.pp.cp.booking-outcome')) outcomes.set(body.bookingId, body)

  const results = samples.map(({ guest, payment, booking }) => {
    const outcome = outcomes.get(booking.id)
    if (!outcome) throw new Error(`Kafka has no decision on the booking of ${guest}`)
    const { originSquadId, orderId, bookingId, paymentDecision } = outcome
    const result =
      payment === 'FAILED'
        ? { status: 'FAILED', failureCode: 'EXPIRED_CARD' }
        : { status: 'SUCCEEDED', providerReference: `sample_${orderId}` }
    return {
      originSquadId,
      orderId,
      bookingId,
      ...paymentDecision,
      settlementRevision: 1,
      ...(paymentDecision.action === 'RELEASE'
        ? { releaseResult: result }
        : { customerRefund: result, providerRecovery: { status: 'NOT_REQUIRED' } }),
    }
  })
  publish(
    'rs.cp.pp.payment-settlement',
    results.map((body) => ({
      key: body.orderId,
      headers: { eventId: randomUUID(), occurredAt: new Date().toISOString() },
      body,
    })),
  )
  for (const sample of samples) {
    const expected = paidAs(sample)
    for (let tries = 0; ; tries++) {
      const { paymentStatus } = await api(sample.email, `/api/bookings/${sample.booking.id}`)
      if (paymentStatus === expected) break
      if (tries === 30)
        throw new Error(`The payment of ${sample.guest} is still ${paymentStatus}, not ${expected}`)
      await sleep(1000)
    }
    did(`${expected.toLowerCase()}: ${sample.guest}`)
  }
}

await waitForServices()
let samples = await look()

let missing = samples.filter((sample) => !sample.booking)
if (missing.length) missing = finishEarlier(missing)
if (missing.length) await add(missing)
samples = await look()

const undecided = samples.filter((s) => s.status !== 'PENDING' && s.booking.status === 'PENDING')
if (undecided.length) await decide(undecided)
samples = await look()

const unpaid = samples.filter(unsettled)
if (unpaid.length) await settle(unpaid)

for (const { email, guest, status, archived, booking } of samples)
  if (archived && booking.status === status && !booking.archived) {
    await api(email, `/api/bookings/${booking.id}/archive`, { method: 'POST' })
    did(`archived: ${guest}`)
  }
console.log(changed ? `Done, ${changed} steps.` : 'Every booking was already there, nothing added.')

// Checks the running setup from outside, over HTTPS like a browser. Run it after the sample data is in.
// "node check.mjs --failover" also stops one web container and booking for a moment.
// "node check.mjs --messages" also prints the Kafka messages of the room lookups and price quotes.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'

import {
  ask,
  call,
  compose,
  dayAfter,
  docker,
  inDays,
  signIn,
  site,
  tokenOf,
  waitForServices,
} from './portal.mjs'
import { bookings, providers } from './seed/data.mjs'

const searchRooms = (searches) =>
  ask(
    'room-search',
    searches.map((search) => ({ matchMode: 'EXACT', limit: 20, ...search })),
  )

const cities = {
  'JP-TYO': 'Tokyo',
  'JP-KYO': 'Kyoto',
  'JP-OSA': 'Osaka',
  'JP-SPK': 'Sapporo',
  'JP-FUK': 'Fukuoka',
  'JP-NRA': 'Nara',
  'KR-SEL': 'Seoul',
  'KR-PUS': 'Busan',
  'KR-CJU': 'Jeju',
  'KR-ICN': 'Incheon',
  'KR-TAE': 'Daegu',
}
const inCity = (cityCode) => ({ cityCode, city: cities[cityCode], country: cityCode.slice(0, 2) })
/** The sample providers with a branch in the city, by name. */
const expectedIn = (cityCode) =>
  providers
    .filter(({ countries = {} }) =>
      Object.values(countries).some(({ branches }) =>
        branches.some((branch) => branch.cityCode === cityCode),
      ),
    )
    .map(({ companyName }) => companyName)
    .sort()

const bookingTopics = [
  'booking-quote.request',
  'booking-create.request',
  'booking-status.request',
  'booking-cancel.request',
  'payment-settlement',
]
/** Every part of these topics has a reader in the group. Kafka needs a moment to share them out again. */
async function listening(group, topics) {
  let missing
  for (let tries = 0; tries < 20; tries++) {
    const rows = compose(
      'exec',
      '-T',
      'kafka',
      '/opt/kafka/bin/kafka-consumer-groups.sh',
      '--bootstrap-server',
      'kafka:9092',
      '--describe',
      '--group',
      group,
    )
      .split('\n')
      .map((line) => line.trim().split(/\s+/))
    // The columns: group, topic, partition, current offset, end offset, lag, consumer.
    missing = topics.filter((topic) => {
      const parts = rows.filter((row) => row[1] === `rs.cp.pp.${topic}`)
      return parts.length !== 3 || parts.some((row) => row[6] === '-')
    })
    if (missing.length === 0) return
    await sleep(2000)
  }
  assert.fail(`${group}: nobody reads ${missing.join(', ')}`)
}

/** Stops a container while the test runs. */
async function without(container, test) {
  docker(['stop', container])
  try {
    await test()
  } finally {
    docker(['start', container])
  }
}

const checks = {
  'HTTPS serves the web app': async () => {
    const page = await call('/sign-in')
    assert.equal(page.status, 200)
    assert.match(String(page.body), /<div id="root">/)
  },

  'the gateway reaches account and property, and asks for a token': async () => {
    assert.equal((await call('/api/auth/countries')).status, 200)
    assert.equal((await call('/api/catalogue-media/JP/none')).status, 404)
    assert.equal((await call('/api/providers/me')).status, 401)
    assert.equal((await call('/api/catalogue/JP/branches')).status, 401)
    assert.equal((await call('/api/bookings')).status, 401)
  },

  'providers of both shards sign in and see their branches': async () => {
    for (const [email, country, branches] of [
      ['reception@sakurastay.example', 'JP', ['Kyoto Gion', 'Osaka Namba']],
      ['reception@sakurastay.example', 'KR', ['Seoul Gangnam']],
      ['hello@haneulhouse.example', 'KR', ['Busan Haeundae']],
    ]) {
      const answer = await signIn(email)
      assert.equal(answer.status, 200, email)
      const token = answer.json().accessToken
      const list = await call(`/api/catalogue/${country}/branches`, { token })
      assert.equal(list.status, 200, email)
      assert.deepEqual(
        list
          .json()
          .map((branch) => branch.name)
          .sort(),
        branches,
      )
    }
  },

  'the session cookie is only sent over HTTPS and renews the session': async () => {
    const [cookie] = (await signIn('reception@sakurastay.example')).headers['set-cookie']
    assert.match(
      cookie,
      /^refresh_token=[^;]+; Path=\/api\/auth;.* Secure; HttpOnly; SameSite=Strict$/,
    )
    const renewed = await call('/api/auth/refresh', {
      method: 'POST',
      cookie: cookie.split(';')[0],
    })
    assert.equal(renewed.status, 200)
    assert.ok(renewed.json().accessToken)
  },

  'room photos open at the address people use': async () => {
    const token = await tokenOf('reception@sakurastay.example')
    const branches = (await call('/api/catalogue/JP/branches', { token })).json()
    const { branchId } = branches.find((branch) => branch.name === 'Osaka Namba')
    const rooms = (await call(`/api/catalogue/JP/branches/${branchId}/rooms`, { token })).json()
    assert.equal(rooms.length, 4, 'the archived room is not in the list')
    const { url } = rooms.find((room) => room.name === 'Deluxe twin').images[0]
    assert.ok(url.startsWith(`${site}/`), url)
    const photo = await call(url)
    assert.equal(photo.status, 200)
    assert.equal(photo.headers['content-type'], 'image/jpeg')
  },

  'an account that is not activated can not sign in': async () => {
    assert.equal((await signIn('office@jejuresort.example')).status, 401)
  },

  'every provider sees their own bookings': async () => {
    for (const [email, samples] of Object.entries(bookings)) {
      const token = await tokenOf(email)
      const counts = await call('/api/bookings/counts', { token })
      assert.equal(counts.status, 200, email)
      // Added up, because bookings change tabs when somebody tries the buttons.
      const { PENDING, CONFIRMED, CANCELLED, ARCHIVED } = counts.json()
      assert.ok(PENDING + CONFIRMED + CANCELLED + ARCHIVED >= samples.length, email)
    }
  },

  'property and booking listen for the Customer Portal on Kafka': async () => {
    await listening('pp-property', ['room-search.request', 'provider-rooms.request'])
    await listening('pp-booking', bookingTopics)
  },

  'a Customer Portal search over Kafka finds the rooms of every city': () => {
    const codes = Object.keys(cities)
    const answers = searchRooms(codes.map(inCity))
    codes.forEach((code, i) => {
      assert.equal(answers[i].status, 'SUCCESS', cities[code])
      const found = answers[i].items.map((item) => item.providerName).sort()
      assert.deepEqual(found, expectedIn(code), cities[code])
    })
  },

  'a search leaves out rooms that are taken on those days': async () => {
    // The Garden suite is the only double room in Kyoto. The sample data sells it out for a week, counted from the
    // day it was added, so the nights come from the service and not from today's date.
    const token = await tokenOf('reception@sakurastay.example')
    const read = async (path) => (await call(`/api/catalogue/JP/${path}`, { token })).json()
    const { branchId } = (await read('branches')).find((branch) => branch.name === 'Kyoto Gion')
    const { roomId } = (await read(`branches/${branchId}/rooms`)).find(
      (room) => room.name === 'Garden suite',
    )
    const days = await read(`rooms/${roomId}/inventory?from=${inDays(1)}&to=${inDays(90)}`)
    const night = days.find((day) => day.availableQuantity === 0)?.date
    assert.ok(night, 'the sold-out nights of the sample data are over: add the sample data again')

    const suite = { ...inCity('JP-KYO'), roomTypes: ['DOUBLE_BED'] }
    const [always, taken] = searchRooms([
      suite,
      { ...suite, checkInDate: night, checkOutDate: dayAfter(night) },
    ])
    assert.equal(always.items.length, 1)
    assert.deepEqual([taken.status, taken.items.length], ['SUCCESS', 0])
  },

  // What the Customer Portal asked to see with real IDs: ISYS3462-Squad10HN/api-contract#35.
  'two Tokyo branches keep their rooms apart, and too many guests get no quote': async () => {
    const email = 'desk@asakusabunks.example'
    const token = await tokenOf(email)
    const read = async (path) => (await call(path, { token })).json()
    const { id: providerId } = await read('/api/providers/me')
    const branches = await read('/api/catalogue/JP/branches')
    const pick = async (branchName, roomName) => {
      const { branchId } = branches.find((branch) => branch.name === branchName)
      const rooms = await read(`/api/catalogue/JP/branches/${branchId}/rooms`)
      return { branchId, roomId: rooms.find((room) => room.name === roomName).roomId }
    }
    const a = await pick('Tokyo Asakusa', 'Small twin')
    const b = await pick('Tokyo Ueno', 'Compact double')

    const stay = { checkInDate: inDays(30), checkOutDate: inDays(32), roomQuantity: 1 }
    const lookups = [a, b].map(({ roomId }) => ({ providerId, roomId, ...stay }))
    const found = ask('provider-rooms', lookups, (request) => request.providerId)

    const quote = (roomId, adults) => ({
      originSquadId: 'SQUAD-10',
      orderId: randomUUID(),
      providerId,
      roomId,
      ...stay,
      adults,
      children: 0,
      membershipTier: 'STANDARD',
    })
    const quotes = [quote(a.roomId, 2), quote(b.roomId, 2), quote(a.roomId, 3)]
    const offers = ask('booking-quote', quotes, (request) => request.orderId)

    if (process.argv.includes('--messages')) {
      console.log(JSON.stringify({ branchA: a, branchB: b }, null, 2))
      const print = (name, sent, got) =>
        console.log(`${name}\n  request ${JSON.stringify(sent)}\n  reply   ${JSON.stringify(got)}`)
      lookups.forEach((lookup, i) => print('provider-rooms', lookup, found[i]))
      quotes.forEach((request, i) => print('booking-quote', request, offers[i]))
    }

    // A lookup names no branch. The answer has the one the room is really in, and only that room.
    for (const [i, { roomId, branchId }] of [a, b].entries()) {
      assert.equal(found[i].status, 'SUCCESS')
      assert.deepEqual(
        found[i].rooms.map((room) => [room.roomId, room.branchId]),
        [[roomId, branchId]],
      )
      assert.equal(offers[i].status, 'QUOTED')
      const cents = Math.round(found[i].rooms[0].pricePerNight * 100)
      assert.equal(offers[i].amountMinor, cents * 2, 'two nights at the price of the lookup')
    }
    assert.equal(offers[2].status, 'REJECTED')
    assert.equal(offers[2].error.errorCode, 'ERR_ROOM_UNAVAILABLE')
  },
}

if (process.argv.includes('--failover')) {
  checks['the web app stays up when one web container stops'] = async () => {
    const [first, second] = compose('ps', '-q', 'web').split('\n')
    assert.ok(second, 'two web containers are running')
    await without(first, async () => {
      for (let i = 0; i < 20; i++) assert.equal((await call('/')).status, 200)
    })
  }

  checks['the standby takes over when booking stops, for the web app and on Kafka'] = async () => {
    const token = await tokenOf('reception@sakurastay.example')
    await without(compose('ps', '-q', 'booking'), async () => {
      for (let i = 0; i < 20; i++)
        assert.equal((await call('/api/bookings/counts', { token })).status, 200)
      await listening('pp-booking', bookingTopics)
    })
  }
}

await waitForServices()
for (const [name, check] of Object.entries(checks)) {
  try {
    await check()
    console.log(`ok    ${name}`)
  } catch (error) {
    process.exitCode = 1
    console.log(`FAIL  ${name}\n      ${error.message}`)
  }
}

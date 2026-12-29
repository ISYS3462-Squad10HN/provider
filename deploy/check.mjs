// Checks the running setup from outside, over HTTPS like a browser. Run it after the sample data is in.
// "node check.mjs --failover" also stops one web container and booking for a moment.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { request } from 'node:https'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const folder = fileURLToPath(new URL('.', import.meta.url))
const settings = Object.fromEntries(
  readFileSync(new URL('.env', import.meta.url), 'utf8')
    .split(/\r?\n/)
    .filter((line) => /^\w+=/.test(line))
    .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]),
)
const site = settings.PUBLIC_URL
const password = settings.SEED_PASSWORD

const docker = (args) => execFileSync('docker', args, { cwd: folder, encoding: 'utf8' }).trim()
const compose = (...args) => docker(['compose', ...args])
const ca = compose('exec', '-T', 'caddy', 'cat', '/data/caddy/pki/authorities/local/root.crt')

/** A new connection each time, with caddy's certificate checked. */
function call(path, { method = 'GET', json, token, cookie } = {}) {
  const { promise, resolve, reject } = Promise.withResolvers()
  const url = new URL(path, site)
  const sent = request(
    url,
    {
      method,
      ca,
      agent: false,
      timeout: 35_000,
      headers: {
        // As the browser sends it: the services refuse any other address.
        Origin: site,
        ...(json && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(cookie && { Cookie: cookie }),
      },
    },
    (response) => {
      const parts = []
      response.on('data', (part) => parts.push(part))
      response.on('error', reject)
      response.on('end', () => {
        const body = Buffer.concat(parts)
        resolve({
          status: response.statusCode,
          headers: response.headers,
          body,
          json: () => JSON.parse(body),
        })
      })
    },
  )
  sent.on('timeout', () => sent.destroy(new Error(`No answer from ${path}`)))
  sent.on('error', reject)
  sent.end(json && JSON.stringify(json))
  return promise
}
const signIn = (identifier, secret = password) =>
  call('/api/auth/login', { method: 'POST', json: { identifier, password: secret } })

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
    const token = (await signIn('reception@sakurastay.example')).json().accessToken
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

  'booking knows the signed-in provider': async () => {
    const token = (await signIn('reception@sakurastay.example')).json().accessToken
    const counts = await call('/api/bookings/counts', { token })
    assert.equal(counts.status, 200)
    assert.deepEqual(Object.keys(counts.json()).sort(), [
      'ARCHIVED',
      'CANCELLED',
      'CONFIRMED',
      'PENDING',
    ])
  },

  'property and booking listen for the Customer Portal on Kafka': async () => {
    await listening('pp-property', ['room-search.request', 'provider-rooms.request'])
    await listening('pp-booking', bookingTopics)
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
    const token = (await signIn('reception@sakurastay.example')).json().accessToken
    await without(compose('ps', '-q', 'booking'), async () => {
      for (let i = 0; i < 20; i++)
        assert.equal((await call('/api/bookings/counts', { token })).status, 200)
      await listening('pp-booking', bookingTopics)
    })
  }
}

// After a start the gateway needs a few seconds to find the services.
const answersFrom = async (path) => (await call(path)).status < 500
for (const path of ['/api/auth/countries', '/api/catalogue-media/JP/none'])
  for (let tries = 0; tries < 30 && !(await answersFrom(path).catch(() => false)); tries++)
    await sleep(2000)

for (const [name, check] of Object.entries(checks)) {
  try {
    await check()
    console.log(`ok    ${name}`)
  } catch (error) {
    process.exitCode = 1
    console.log(`FAIL  ${name}\n      ${error.message}`)
  }
}

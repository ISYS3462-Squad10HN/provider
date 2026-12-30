// What the scripts that run on this computer share: the settings, HTTPS calls as the browser makes them, and Kafka
// messages as the Customer Portal sends them.
import { randomUUID } from 'node:crypto'
import { execFileSync, spawnSync } from 'node:child_process'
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
export const site = settings.PUBLIC_URL
const password = settings.SEED_PASSWORD

export const docker = (args) =>
  execFileSync('docker', args, { cwd: folder, encoding: 'utf8' }).trim()
export const compose = (...args) => docker(['compose', ...args])
const ca = compose('exec', '-T', 'caddy', 'cat', '/data/caddy/pki/authorities/local/root.crt')

/** A new connection each time, with caddy's certificate checked. */
function send(path, { method = 'GET', json, token, cookie }) {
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

/** Calls the portal, and waits when it reaches the gateway's limit. */
export async function call(path, options = {}) {
  for (;;) {
    const answer = await send(path, options)
    if (answer.status !== 429) return answer
    const seconds = Number(answer.headers['retry-after']) || 5
    console.log(`      Request limit reached, waiting ${seconds} s`)
    await sleep(seconds * 1000)
  }
}

/** After a start the gateway needs a few seconds to find the services. */
export async function waitForServices() {
  const answersFrom = async (path) => (await call(path)).status < 500
  for (const path of ['/api/auth/countries', '/api/catalogue-media/JP/none'])
    for (let tries = 0; tries < 30 && !(await answersFrom(path).catch(() => false)); tries++)
      await sleep(2000)
}

export const signIn = (identifier, secret = password) =>
  call('/api/auth/login', { method: 'POST', json: { identifier, password: secret } })

const tokens = {}
/** One sign-in per account for whatever only needs a token, because the gateway limits them. */
export const tokenOf = async (email) => (tokens[email] ??= (await signIn(email)).json().accessToken)

const DAY = 86_400_000
/** A date as the services write it, some days from today. */
export const inDays = (days) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10)
export const dayAfter = (date) => new Date(Date.parse(date) + DAY).toISOString().slice(0, 10)

const kafka = (command, ...args) =>
  ['compose', 'exec', '-T', 'kafka', `/opt/kafka/bin/${command}.sh`].concat(
    ['--bootstrap-server', 'kafka:9092'],
    args,
  )

/** Sends messages, each with its key, headers and body. */
export function publish(topic, messages) {
  const lines = messages.map(({ key, headers, body }) => {
    const written = Object.entries(headers).map(([header, value]) => `${header}:${value}`)
    return `${written.join(',')}\t${key}\t${JSON.stringify(body)}\n`
  })
  const parse = ['--property', 'parse.headers=true', '--property', 'parse.key=true']
  execFileSync('docker', kafka('kafka-console-producer', '--topic', topic, ...parse), {
    cwd: folder,
    input: lines.join(''),
    stdio: ['pipe', 'ignore', 'pipe'],
  })
}

/** How many messages a topic holds now. Fails when Kafka doesn't say. */
function sizeOf(topic) {
  const sum = (time) =>
    docker(kafka('kafka-get-offsets', '--topic', topic, '--time', time))
      .split('\n')
      .reduce((total, line) => total + Number(line.split(':')[2]), 0)
  const size = sum('latest') - sum('earliest')
  if (Number.isNaN(size)) throw new Error(`Kafka doesn't say how many messages ${topic} has`)
  return size
}

/**
 * Every message there is, as its headers and its body. Stops after 6 quiet seconds, so it also gets answers that are
 * just coming in. The consumer stops in the same way, without an error, when it can't reach Kafka. That must not look
 * like an empty topic, so the messages are counted first.
 */
export function readTopic(topic) {
  const size = sizeOf(topic)
  let lines = []
  for (let tries = 0; tries < 3; tries++) {
    lines = consume(topic)
    if (lines.length >= size) return lines.filter((line) => line.includes('{')).map(parse)
  }
  throw new Error(`Could only read ${lines.length} of ${size} messages of ${topic}, try again`)
}

const parse = (line) => ({
  headers: line.slice(0, line.indexOf('{')),
  body: JSON.parse(line.slice(line.indexOf('{'))),
})

function consume(topic) {
  const all = ['--from-beginning', '--timeout-ms', '6000', '--property', 'print.headers=true']
  const { stdout } = spawnSync(
    'docker',
    kafka('kafka-console-consumer', '--topic', topic, ...all),
    { cwd: folder, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  )
  return (stdout ?? '').split('\n').filter((line) => line.trim())
}

/**
 * Sends requests over Kafka as the Customer Portal does, and returns the answers in the same order.
 * `keyOf` gives a message its key: booking only takes the order's ID.
 */
export function ask(name, requests, keyOf = () => randomUUID()) {
  const replyTo = `rs.pp.cp.${name}.reply`
  const messages = requests.map((body) => ({
    key: keyOf(body),
    headers: {
      correlationId: randomUUID(),
      idempotencyKey: randomUUID(),
      replyTo,
      sentAt: new Date().toISOString(),
    },
    body,
  }))
  publish(`rs.cp.pp.${name}.request`, messages)
  let missing
  for (let tries = 0; tries < 5; tries++) {
    const sent = readTopic(replyTo)
    const answers = messages.map(({ headers }) =>
      sent.find((a) => a.headers.includes(`correlationId:${headers.correlationId}`)),
    )
    if (answers.every(Boolean)) return answers.map((answer) => answer.body)
    missing = messages[answers.indexOf(undefined)].body
  }
  throw new Error(
    `No ${name} answer yet, try again in a minute. Waiting for ${JSON.stringify(missing)}`,
  )
}

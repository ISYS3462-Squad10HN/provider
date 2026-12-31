// Adds the sample data through the gateway, the way the web app would. What is already there is left alone, so it
// can run again, also after it was interrupted.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

import { providers } from './data.mjs'

const discoveryPhotos = ['double.webp', 'double-side.webp']
const setting = (name) => {
  const value = process.env[name]
  if (!value) throw new Error(`Set ${name}`)
  return value.replace(/\/$/, '')
}
const gateway = setting('GATEWAY_URL')
const mailbox = setting('MAILBOX_URL')
const password = setting('SEED_PASSWORD')
const photos = setting('PHOTOS')

let created = 0
const added = (what) => {
  created++
  console.log(`  + ${what}`)
}

/** Sends a request and returns the answer when its status is one of `accept`. Anything else stops the script. */
async function call(method, path, { token, json, form, accept = [200, 201, 204] } = {}) {
  for (;;) {
    const response = await fetch(gateway + path, {
      method,
      headers: {
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(json && { 'Content-Type': 'application/json' }),
      },
      body: json ? JSON.stringify(json) : form,
    })
    const text = await response.text()
    if (response.status === 429) {
      const seconds = Number(response.headers.get('retry-after')) || 5
      console.log(`  Request limit reached, waiting ${seconds} s`)
      await sleep(seconds * 1000)
      continue
    }
    if (!accept.includes(response.status))
      throw new Error(`${method} ${path} answered ${response.status}: ${text.slice(0, 500)}`)
    return { status: response.status, body: text ? JSON.parse(text) : null }
  }
}

/** The gateway needs a moment to find a service that has just started. */
async function waitForServices() {
  // Open addresses of account and property. No photo has this ID, so property answers "not found" once it is there.
  for (const path of ['/api/auth/countries', '/api/catalogue-media/JP/none']) {
    const deadline = Date.now() + 120_000
    for (;;) {
      const status = await fetch(gateway + path).then(
        (response) => response.status,
        () => 0,
      )
      if (status > 0 && status < 500) break
      if (Date.now() > deadline)
        throw new Error(`${path} still answers ${status || 'nothing'} after 2 minutes`)
      await sleep(2000)
    }
  }
}

const mailTo = async (email) => {
  const query = encodeURIComponent(`to:"${email}"`)
  const response = await fetch(`${mailbox}/api/v1/search?query=${query}`)
  if (!response.ok) throw new Error(`The mailbox answered ${response.status}`)
  return (await response.json()).messages
}

/** Runs `send` and returns the token from the activation email it causes, or null when none arrives. */
async function activationToken(email, send) {
  const before = new Set((await mailTo(email)).map((message) => message.ID))
  await send()
  for (let tries = 0; tries < 30; tries++) {
    const message = (await mailTo(email)).find(({ ID }) => !before.has(ID))
    if (message) {
      const { Text } = await (await fetch(`${mailbox}/api/v1/message/${message.ID}`)).json()
      const token = /[?&]token=([\w-]+)/.exec(Text)?.[1]
      if (!token) throw new Error(`No activation link in the email to ${email}`)
      return token
    }
    await sleep(500)
  }
  return null
}

async function signIn(email) {
  const { status, body } = await call('POST', '/api/auth/login', {
    json: { identifier: email, password },
    accept: [200, 401],
  })
  return status === 200 ? body.accessToken : null
}

/** An access token for the provider, or null for the one that is left waiting for activation. */
async function account({ email, phone, countryCode, companyName, address, activated = true }) {
  const existing = await signIn(email)
  if (existing) return existing

  /** False when somebody already signed up with this email or phone, activated or not. */
  const signUp = async () => {
    const { status } = await call('POST', '/api/auth/register/local', {
      json: { email, phone, countryCode, companyName, address, password, repeatPassword: password },
      accept: [200, 409],
    })
    return status === 200
  }
  if (!activated) {
    console.log((await signUp()) ? '  Waits for activation' : '  Already signed up')
    return null
  }
  const link = await activationToken(email, async () => {
    // Signed up in a run that stopped before activating: ask for a new link. Only a waiting account gets one.
    if (!(await signUp())) await call('POST', '/api/auth/activation/resend', { json: { email } })
  })
  if (!link)
    throw new Error(
      `${email} can't sign in and got no activation email. Was SEED_PASSWORD changed after the first run?`,
    )
  await call('POST', '/api/auth/activate', { json: { activationToken: link } })
  added('account, activated')
  const token = await signIn(email)
  if (!token) throw new Error(`${email} can't sign in after activation`)
  return token
}

/** A date as the services write it, some days from today. */
const inDays = (days) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)

async function category(token, wanted) {
  const { body: profile } = await call('GET', '/api/providers/me', { token })
  console.log(`  Provider ID ${profile.id}`)
  if (!wanted || profile.category) return
  const { companyName, phone, address } = profile
  await call('PUT', '/api/providers/me', {
    token,
    json: { companyName, phone, address, category: wanted },
  })
  added(`category ${wanted}`)
}

async function addPhotos(token, base, room, files, discovery = false) {
  const directory = discovery ? new URL('./discovery/', import.meta.url) : photos
  const type = discovery ? 'image/webp' : 'image/jpeg'
  const load = (file) => readFile(discovery ? new URL(file, directory) : join(directory, file))

  if (discovery) {
    if (room.images.length > files.length) throw new Error('Unexpected extra Discovery pilot photos')
    const country = base.split('/').at(-1)
    for (const [index, { imageId }] of room.images.entries()) {
      const response = await fetch(`${gateway}/api/catalogue-media/${country}/${encodeURIComponent(imageId)}`)
      const bytes = Buffer.from(await response.arrayBuffer())
      if (!response.ok || response.headers.get('content-type') !== type || !bytes.equals(await load(files[index])))
        throw new Error(`Unexpected Discovery pilot photo at position ${index + 1}`)
    }
  }

  for (const file of files.slice(room.images.length)) {
    const form = new FormData()
    form.append(
      'file',
      new Blob([await load(file)], { type }),
      file,
    )
    form.append('caption', room.name)
    await call('POST', `${base}/rooms/${room.roomId}/images`, { token, form })
    added(`photo for ${room.name}`)
  }
}

/** Writes the busy days once: a room that has any coming day filled in is left alone. */
async function addBusyDays(token, base, room, busy) {
  const path = `${base}/rooms/${room.roomId}/inventory`
  const { body: known } = await call('GET', `${path}?from=${inDays(1)}&to=${inDays(90)}`, { token })
  if (known.length) return
  const days = busy.flatMap(({ from, nights, left }) =>
    Array.from({ length: nights }, (_, night) => ({
      date: inDays(from + night),
      availableQuantity: left,
    })),
  )
  await call('PUT', path, { token, json: days })
  added(`busy days for ${room.name}`)
}

async function catalogue(token, country, { packages = [], branches }) {
  const base = `/api/catalogue/${country}`
  const list = async (path) => (await call('GET', base + path, { token })).body
  const currency = { JP: 'JPY', KR: 'KRW' }[country]

  const policies = await list('/policies')
  const policyId = {}
  for (const sample of packages) {
    const { packageName, discountPercentage, ended = false, startsInDays, endsInDays } = sample
    let policy = policies.find((p) => p.packageName === packageName)
    const input = {
      packageName,
      description: null,
      discountPercentage,
      startsOn: startsInDays === undefined ? null : inDays(startsInDays),
      endsOn: endsInDays === undefined ? null : inDays(endsInDays),
    }
    if (!policy) {
      policy = (await call('POST', `${base}/policies`, { token, json: { ...input, active: true } }))
        .body
      added(`package ${packageName} (${country})`)
    }
    if (ended && policy.active)
      await call('PUT', `${base}/policies/${policy.policyId}`, {
        token,
        json: { ...input, active: false },
      })
    policyId[packageName] = policy.policyId
  }

  const existingBranches = await list('/branches')
  const archived = await list('/rooms/archived')
  for (const { rooms, ...input } of branches) {
    let branch = existingBranches.find((b) => b.name === input.name)
    if (!branch) {
      branch = (await call('POST', `${base}/branches`, { token, json: input })).body
      added(`branch ${input.name}`)
    }
    const existingRooms = await list(`/branches/${branch.branchId}/rooms`)
    for (const sample of rooms) {
      if (archived.some((r) => r.name === sample.name && r.branchId === branch.branchId)) continue
      let room = existingRooms.find((r) => r.name === sample.name)
      if (!room) {
        const {
          package: packageName,
          shared = false,
          photos: _,
          busy: __,
          archived: ___,
          discoveryGallery: ____,
          ...fields
        } = sample
        room = (
          await call('POST', `${base}/branches/${branch.branchId}/rooms`, {
            token,
            json: {
              ...fields,
              currency,
              sharedOnPartnerSites: shared,
              policyId: packageName ? policyId[packageName] : null,
            },
          })
        ).body
        added(`room ${sample.name}, ${input.name}`)
      }
      // From the first missing one on: an earlier run may have stopped halfway.
      const files = sample.discoveryGallery ? discoveryPhotos : (sample.photos ?? [])
      await addPhotos(token, base, room, files, sample.discoveryGallery)
      if (sample.discoveryGallery) console.log(`  Discovery pilot branch ${branch.branchId}, room ${room.roomId}`)
      if (sample.busy) await addBusyDays(token, base, room, sample.busy)
      if (sample.archived) await call('DELETE', `${base}/rooms/${room.roomId}`, { token })
    }
  }
}

await waitForServices()
for (const provider of providers) {
  console.log(`${provider.companyName} <${provider.email}>`)
  const token = await account(provider)
  if (!token) continue
  await category(token, provider.category)
  for (const [country, data] of Object.entries(provider.countries ?? {}))
    await catalogue(token, country, data)
}
console.log(created ? `Added ${created} things.` : 'Everything was already there, nothing added.')

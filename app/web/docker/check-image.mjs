// Runs the built image next to a stand-in gateway and checks how it serves the app.
// Usage: docker build -t provider-web . && node docker/check-image.mjs [image]
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'

const image = process.argv[2] ?? 'provider-web'
const network = `provider-web-check-${process.pid}`
const web = `${network}-app`
const gateway = `${network}-gateway`

const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8', stdio: 'pipe' }).trim()
const quietly = (...args) => {
  try {
    docker(...args)
  } catch {
    // Nothing to remove.
  }
}
const cleanUp = () => {
  quietly('rm', '-f', web, gateway)
  quietly('network', 'rm', network)
}

// Answers with what it received, so the checks can see what nginx passed on.
const standIn = `
  require('node:http').createServer((req, res) => {
    let bytes = 0
    req.on('data', (part) => { bytes += part.length })
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json')
      res.setHeader('Set-Cookie', 'refresh=abc; HttpOnly; Secure; SameSite=Strict; Path=/api/auth')
      res.end(JSON.stringify({ method: req.method, url: req.url, headers: req.headers, bytes }))
    })
  }).listen(9000)
`

let base
const get = (path, options) => fetch(base + path, options)
async function until(what, ready) {
  for (let tries = 0; tries < 60; tries++) {
    if (await ready().catch(() => false)) return
    await sleep(500)
  }
  throw new Error(`Timed out waiting for ${what}`)
}

const checks = {
  'starts and serves the app while the gateway is down': async () => {
    const page = await get('/')
    assert.equal(page.status, 200)
    assert.match(await page.text(), /<div id="root">/)
    const call = await get('/api/branches')
    assert.ok([502, 504].includes(call.status), `expected 502 or 504, got ${call.status}`)
  },

  'reaches the gateway once it is up, with no restart': async () => {
    docker(
      'run',
      '-d',
      '--name',
      gateway,
      '--network',
      network,
      'node:24-alpine',
      'node',
      '-e',
      standIn,
    )
    await until('the gateway', async () => (await get('/api/ping')).status === 200)
  },

  'opens any page address, always fresh': async () => {
    for (const path of [
      '/',
      '/sign-in',
      '/branches/3/rooms/7/edit',
      '/auth/callback?ticket=t',
      '/login',
      '/apiary',
    ]) {
      const page = await get(path)
      assert.equal(page.status, 200, path)
      assert.match(page.headers.get('content-type'), /text\/html/, path)
      assert.equal(page.headers.get('cache-control'), 'no-cache', path)
      const again = await get(path, { headers: { 'If-None-Match': page.headers.get('etag') } })
      assert.equal(again.status, 304, `${path} again`)
    }
  },

  'keeps hashed files for a year, compressed': async () => {
    const html = await (await get('/')).text()
    const files = html.match(/\/assets\/[^"]+\.(js|css)/g)
    assert.ok(files.length >= 2, 'the page links a script and a style sheet')
    for (const file of files) {
      const asset = await get(file, { headers: { 'Accept-Encoding': 'gzip' } })
      assert.equal(asset.status, 200, file)
      assert.equal(asset.headers.get('cache-control'), 'public, max-age=31536000, immutable', file)
      // Very small files are sent as they are.
      if ((await asset.arrayBuffer()).byteLength >= 1024)
        assert.equal(asset.headers.get('content-encoding'), 'gzip', file)
    }
  },

  'answers 404 for a file of an older release': async () => {
    const asset = await get('/assets/BookingsPage-old.js')
    assert.equal(asset.status, 404)
    assert.equal(asset.headers.get('cache-control'), null)
  },

  'passes API calls on unchanged': async () => {
    const path = '/api/search/rooms?q=caf%C3%A9%20%26%20bar&city=Tokyo%2FShibuya'
    const answer = await get(path, {
      headers: { Authorization: 'Bearer token', Cookie: 'refresh=abc' },
    })
    const seen = await answer.json()
    assert.equal(seen.url, path)
    assert.equal(seen.headers.authorization, 'Bearer token')
    assert.equal(seen.headers.cookie, 'refresh=abc')
    assert.match(answer.headers.get('set-cookie'), /^refresh=abc; HttpOnly; Secure/)
  },

  'tells the services the address the browser used': async () => {
    const { host } = new URL(base)
    for (const path of [
      '/api/auth/login',
      '/oauth2/authorization/google',
      '/login/oauth2/code/google',
    ]) {
      const direct = await (await get(path)).json()
      assert.equal(direct.url, path)
      assert.equal(direct.headers['x-forwarded-host'], host)
      assert.equal(direct.headers['x-forwarded-proto'], 'http')
      const behindIngress = await (
        await get(path, { headers: { 'X-Forwarded-Proto': 'https' } })
      ).json()
      assert.equal(behindIngress.headers['x-forwarded-proto'], 'https')
    }
  },

  'lets a 5 MB photo through': async () => {
    const bytes = 5 * 1024 * 1024 + 2000
    const answer = await get('/api/providers/me/logo', {
      method: 'POST',
      body: Buffer.alloc(bytes),
    })
    assert.equal(answer.status, 200)
    assert.equal((await answer.json()).bytes, bytes)
  },

  'does not run as root': async () => {
    assert.notEqual(docker('exec', web, 'id', '-u'), '0')
  },
}

cleanUp()
try {
  docker('network', 'create', network)
  docker(
    'run',
    '-d',
    '--name',
    web,
    '--network',
    network,
    '-p',
    '127.0.0.1::8080',
    '-e',
    `GATEWAY_URL=http://${gateway}:9000`,
    image,
  )
  base = `http://${docker('port', web, '8080').split('\n')[0]}`
  await until('the web app', async () => (await get('/')).ok)
  for (const [name, check] of Object.entries(checks)) {
    await check()
    console.log(`ok  ${name}`)
  }
} catch (error) {
  console.error(error)
  try {
    console.error(docker('logs', web))
  } catch {
    // The container never started.
  }
  process.exitCode = 1
} finally {
  cleanUp()
}

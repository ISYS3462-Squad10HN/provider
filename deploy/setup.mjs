// Writes .env with new random passwords. It never replaces an existing one: the databases keep the password they
// were created with.
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

const target = new URL('.env', import.meta.url)
if (existsSync(target)) {
  console.log('.env is already there, nothing changed.')
  process.exit()
}

const make = {
  ACCOUNT_JWE_KEY: () => randomBytes(32).toString('base64'),
  SEED_PASSWORD: () => `Demo-1${randomBytes(6).toString('hex')}`,
}
const secret = () => randomBytes(24).toString('hex')

const example = readFileSync(new URL('.env.example', import.meta.url), 'utf8')
const filled = example.replace(/^(\w+)=\r?$/gm, (_, name) => `${name}=${(make[name] ?? secret)()}`)
writeFileSync(target, filled, { mode: 0o600, flag: 'wx' })
console.log('Wrote .env. The password of the sample accounts is SEED_PASSWORD in it.')

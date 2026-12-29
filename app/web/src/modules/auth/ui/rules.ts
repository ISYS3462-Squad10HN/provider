// Account field rules from the SRS (PP-REG-M01 to M03), shared by sign-up and Profile. Pure functions, so they
// are unit-tested. The backend checks the same rules again (requests can skip the browser).

export const EMAIL_MAX = 254

// Every country's international calling code (ITU-T E.164), by ISO 3166 code. Several countries share one code
// (+1, +7, +44 …), so the phone field picks a country and stores its code.
const CALLING_CODES =
  'AD376 AE971 AF93 AG1 AI1 AL355 AM374 AO244 AR54 AS1 AT43 AU61 AW297 AX358 AZ994 BA387 BB1 BD880 BE32 ' +
  'BF226 BG359 BH973 BI257 BJ229 BL590 BM1 BN673 BO591 BQ599 BR55 BS1 BT975 BW267 BY375 BZ501 CA1 CC61 ' +
  'CD243 CF236 CG242 CH41 CI225 CK682 CL56 CM237 CN86 CO57 CR506 CU53 CV238 CW599 CX61 CY357 CZ420 DE49 ' +
  'DJ253 DK45 DM1 DO1 DZ213 EC593 EE372 EG20 EH212 ER291 ES34 ET251 FI358 FJ679 FK500 FM691 FO298 FR33 ' +
  'GA241 GB44 GD1 GE995 GF594 GG44 GH233 GI350 GL299 GM220 GN224 GP590 GQ240 GR30 GT502 GU1 GW245 GY592 ' +
  'HK852 HN504 HR385 HT509 HU36 ID62 IE353 IL972 IM44 IN91 IO246 IQ964 IR98 IS354 IT39 JE44 JM1 JO962 ' +
  'JP81 KE254 KG996 KH855 KI686 KM269 KN1 KP850 KR82 KW965 KY1 KZ7 LA856 LB961 LC1 LI423 LK94 LR231 ' +
  'LS266 LT370 LU352 LV371 LY218 MA212 MC377 MD373 ME382 MF590 MG261 MH692 MK389 ML223 MM95 MN976 MO853 ' +
  'MP1 MQ596 MR222 MS1 MT356 MU230 MV960 MW265 MX52 MY60 MZ258 NA264 NC687 NE227 NF672 NG234 NI505 NL31 ' +
  'NO47 NP977 NR674 NU683 NZ64 OM968 PA507 PE51 PF689 PG675 PH63 PK92 PL48 PM508 PR1 PS970 PT351 PW680 ' +
  'PY595 QA974 RE262 RO40 RS381 RU7 RW250 SA966 SB677 SC248 SD249 SE46 SG65 SH290 SI386 SJ47 SK421 ' +
  'SL232 SM378 SN221 SO252 SR597 SS211 ST239 SV503 SX1 SY963 SZ268 TC1 TD235 TG228 TH66 TJ992 TK690 ' +
  'TL670 TM993 TN216 TO676 TR90 TT1 TV688 TW886 TZ255 UA380 UG256 US1 UY598 UZ998 VA39 VC1 VE58 VG1 ' +
  'VI1 VN84 VU678 WF681 WS685 XK383 YE967 YT262 ZA27 ZM260 ZW263'

const regionNames = new Intl.DisplayNames('en', { type: 'region' })

export interface CallingCode {
  /** ISO 3166 code, e.g. "JP" */
  country: string
  name: string
  /** "+81" */
  code: string
  /** "+81 Japan". Code first: a narrow field cuts off the end of a long country name, never the code. */
  label: string
}

/** Every country with its calling code (PP-REG-M03: a valid international dialing code), Japan and Korea first. */
export const callingCodes: CallingCode[] = CALLING_CODES.split(' ')
  .map((entry) => {
    const country = entry.slice(0, 2)
    const name = regionNames.of(country) ?? country
    const code = `+${entry.slice(2)}`
    return { country, name, code, label: `${code} ${name}` }
  })
  .sort(
    (a, b) =>
      Number(b.country === 'JP') - Number(a.country === 'JP') ||
      Number(b.country === 'KR') - Number(a.country === 'KR') ||
      a.name.localeCompare(b.name),
  )

// The usual country for a shared code when nothing better is known.
const USUAL: Record<string, string> = {
  '+1': 'US',
  '+7': 'RU',
  '+44': 'GB',
  '+61': 'AU',
  '+39': 'IT',
}

/** The country to show for a saved calling code: the residence country if it uses that code, else the usual one. */
export function countryForCode(code: string, residence?: string) {
  const matches = callingCodes.filter((c) => c.code === code)
  return (
    matches.find((c) => c.country === residence) ??
    matches.find((c) => c.country === USUAL[code]) ??
    matches[0]
  )?.country
}

/** A saved phone number ("+819012345678") as the phone field shows it: country, its calling code, and the rest. */
export function splitPhone(phone: string, residence?: string) {
  // No calling code is the start of another one, so at most one matches.
  const code = callingCodes.find((c) => phone.startsWith(c.code))?.code ?? ''
  return {
    country: countryForCode(code, residence) ?? '',
    dialCode: code,
    number: phone.slice(code.length).replace(/^\+/, ''),
  }
}

/** PP-REG-M02: local-part@domain, under 255 characters, letters, digits, "-" and "_", a dot in the domain. */
export function validateEmail(value: string): string | undefined {
  const email = value.trim()
  if (!email) return 'Enter an email address.'
  if (email.length > EMAIL_MAX) return `Use ${EMAIL_MAX} characters or fewer.`
  if (!/^[A-Za-z0-9_-]+@[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)+$/.test(email))
    return 'Enter an email like name@company.jp, using only letters, numbers, "-" and "_".'
  return undefined
}

/** The digits of a phone number typed with spaces or hyphens ("90 1234 5678" → "9012345678"). */
export const phoneDigits = (value: string) => value.replace(/[\s-]/g, '')

/**
 * "+81" and "090 1234 5678" → "+819012345678": the leading 0 is dialled only inside the country. Italy's is part of
 * the number and stays.
 */
export const toE164 = (dialCode: string, number: string) =>
  dialCode + (dialCode === '+39' ? phoneDigits(number) : phoneDigits(number).replace(/^0/, ''))

/** PP-REG-M03: a listed calling code, then digits only, fewer than 13 of them. */
export function validatePhone(dialCode: string, number: string): string | undefined {
  if (!callingCodes.some((c) => c.code === dialCode)) return 'Choose a country calling code.'
  const digits = phoneDigits(number)
  if (!digits) return 'Enter a phone number.'
  if (!/^\d+$/.test(digits)) return 'Use numbers only, without the calling code.'
  if (digits.length < 4 || digits.length > 12) return 'Enter 4 to 12 digits after the calling code.'
  return undefined
}

/**
 * What was typed at sign-in, without the spaces and hyphens of a phone number: "+81 90-1234-5678" → "+819012345678".
 * The account service compares it character by character with the number it stored. That number can have a 0 after
 * the calling code, so a typed 0 is sent as it is. An email is only trimmed.
 */
export function signInIdentifier(typed: string): string {
  const identifier = typed.trim()
  return identifier.startsWith('+') ? phoneDigits(identifier) : identifier
}

export interface PasswordCheck {
  label: string
  met: boolean
}

/** PP-REG-M01, as a checklist the person sees while typing. */
export function passwordChecks(password: string): PasswordCheck[] {
  return [
    { label: '8 or more characters', met: password.length >= 8 },
    { label: 'a number', met: /\d/.test(password) },
    { label: 'an uppercase letter', met: /[A-Z]/.test(password) },
    { label: 'a special character (!@#…)', met: /[^A-Za-z0-9\s]/.test(password) },
  ]
}

export const passwordMeetsRules = (password: string) => passwordChecks(password).every((c) => c.met)

import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSessionStore } from '@/shared/stores/sessionStore'
import {
  dialog,
  errorIsAtTheButtons,
  Failure,
  OFFLINE,
  press,
  reconnect,
  renderScreen,
  signIn,
  slowComputer,
  stubServer,
  type,
} from '@/test/screen'
import type { Profile } from '../services/profileService'
import { ProfileScreen } from './ProfileScreen'

const sakura: Profile = {
  id: 'p-1',
  companyName: 'Sakura Stay',
  category: 'HOTEL',
  email: 'reception@sakurastay.jp',
  phone: '+819012345678',
  address: '1-2-3 Namba, Osaka',
  countryCode: 'JP',
  logoUrl: null,
  authMethod: 'LOCAL',
}
const SAVE = 'PUT /providers/me'
const LOGO = 'POST /providers/me/logo'
const COUNTRY = 'PUT /providers/me/country'
const PASSWORD = 'POST /providers/me/password'

async function open(profile: Partial<Profile> = {}) {
  const server = stubServer({
    'GET /providers/me': { ...sakura, ...profile },
    'GET /auth/countries': [
      { code: 'JP', name: 'Japan' },
      { code: 'KR', name: 'South Korea' },
    ],
    'GET /subscriptions/partner-network': { active: false, status: 'NONE' },
    [SAVE]: ({ body }: { body: object }) => ({ ...sakura, ...profile, ...body }),
  })
  renderScreen([{ path: '/profile', element: <ProfileScreen /> }], '/profile')
  await screen.findByLabelText(/Company name/)
  return server
}

const field = (label: string | RegExp) => screen.getByLabelText(label) as HTMLInputElement
const pick = (file: File) => fireEvent.change(field(/^Logo/), { target: { files: [file] } })

beforeEach(() => {
  signIn()
  URL.createObjectURL = vi.fn(() => 'blob:logo')
  URL.revokeObjectURL = vi.fn()
  // A small logo is sent as it is, so nothing has to be drawn here.
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => ({ width: 100, height: 100, close: () => {} })),
  )
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  useSessionStore.getState().signOut()
})

describe('W-09 save', () => {
  it('keeps what was typed when the profile can’t be refreshed', async () => {
    const server = await open()
    type(/Company name/, 'Sakura Stay Kyoto')
    server.answer('GET /providers/me', new Failure(503))
    await reconnect()
    await waitFor(() => expect(server.calls('GET /providers/me').length).toBeGreaterThan(1))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(field(/Company name/).value).toBe('Sakura Stay Kyoto')
  })

  it('puts the server’s field errors under their fields, and drops one once it is edited', async () => {
    const server = await open()
    server.answer(
      SAVE,
      new Failure(409, {
        message: 'Profile could not be updated',
        errors: [{ field: 'phone', message: 'Already in use' }],
      }),
    )
    type('Number *', '80 1111 2222')
    press('Save changes')
    const taken = 'Another account already uses this phone number.'
    expect(await screen.findByText(taken)).toBeTruthy()
    await waitFor(() => expect(document.activeElement).toBe(field('Number *')))
    expect(screen.queryByText('Profile could not be updated')).toBeNull()

    type('Number *', '80 1111 3333')
    expect(screen.queryByText(taken)).toBeNull()
  })

  it('says so when the server refuses the save without naming a field of the form', async () => {
    const server = await open()
    server.answer(
      SAVE,
      new Failure(400, {
        detail: 'Invalid request',
        errors: [{ field: 'request', message: 'Invalid value' }],
      }),
    )
    type(/Company name/, 'Sakura Stay Namba')
    press('Save changes')
    expect(await screen.findByText('Invalid request')).toBeTruthy()
    expect(errorIsAtTheButtons('Invalid request', 'Save changes')).toBe(true)
  })

  it('sends only what the service lets a provider change, with the phone as one number', async () => {
    const server = await open()
    type('Number *', '080-1111-2222')
    press('Save changes')
    await waitFor(() => expect(server.calls(SAVE)).toHaveLength(1))
    expect(server.calls(SAVE)[0].body).toEqual({
      companyName: 'Sakura Stay',
      category: 'HOTEL',
      phone: '+818011112222',
      address: '1-2-3 Namba, Osaka',
    })
  })

  it('shows the calling code before the country, so a long name never hides it', async () => {
    await open({ phone: '+50021234' })
    const [chosen] = screen.getByLabelText<HTMLSelectElement>('Calling code').selectedOptions
    expect(chosen.text).toMatch(/^\+500 Falkland Islands/)
  })

  it('sends a phone number nobody touched back as it was saved', async () => {
    const server = await open({ phone: '+8109012345678' })
    type(/Company name/, 'Sakura Stay Namba')
    press('Save changes')
    await waitFor(() => expect(server.calls(SAVE)).toHaveLength(1))
    expect(server.calls(SAVE)[0].body).toMatchObject({ phone: '+8109012345678' })
  })

  it('shows the email without letting it be changed', async () => {
    await open()
    expect(screen.getByText('reception@sakurastay.jp')).toBeTruthy()
    expect(screen.queryByRole('textbox', { name: /Email/ })).toBeNull()
  })

  it('offers no password to a Google account', async () => {
    await open({ authMethod: 'SSO' })
    expect(screen.getByText(/From your Google account/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Change password' })).toBeNull()
  })

  it('goes back to the saved values on Cancel, after asking', async () => {
    const server = await open()
    type(/Company name/, 'Something else')
    press('Cancel')
    press('Discard changes', await dialog('Discard your changes?'))
    await waitFor(() => expect(field(/Company name/).value).toBe('Sakura Stay'))
    expect(server.calls(SAVE)).toHaveLength(0)
  })
})

describe('W-09 logo', () => {
  it('sends the picked file after the fields', async () => {
    const server = await open()
    server.answer(LOGO, { ...sakura, logoUrl: '/logo.png' })
    const logo = new File(['x'], 'logo.png', { type: 'image/png' })
    pick(logo)
    press('Save changes')
    await waitFor(() => expect(server.calls(LOGO)).toHaveLength(1))
    expect([...(server.calls(LOGO)[0].body as FormData).entries()]).toEqual([['file', logo]])
    const order = server.sent.map((s) => s.call)
    expect(order.indexOf(SAVE)).toBeLessThan(order.indexOf(LOGO))
  })

  it('keeps the logo to try again when only the logo failed, with the fields shown as saved', async () => {
    const server = await open()
    server.answer(LOGO, new Failure(413))
    type(/Company name/, 'Sakura Stay Namba')
    pick(new File(['x'], 'logo.png', { type: 'image/png' }))
    press('Save changes')
    expect(
      await screen.findByText(/other changes are saved, but the logo is too large/),
    ).toBeTruthy()
    expect(field(/Company name/).value).toBe('Sakura Stay Namba')

    server.answer(LOGO, { ...sakura, companyName: 'Sakura Stay Namba', logoUrl: '/logo.png' })
    press('Save changes')
    expect(await screen.findByText('Saved just now')).toBeTruthy()
    expect(server.calls(LOGO)).toHaveLength(2)
  })

  it('says what is wrong with a logo the service can’t use', async () => {
    const server = await open()
    server.answer(
      LOGO,
      new Failure(400, {
        detail: 'Invalid request',
        errors: [{ field: 'file', message: 'Invalid value' }],
      }),
    )
    pick(new File(['x'], 'logo.png', { type: 'image/png' }))
    press('Save changes')
    expect(await screen.findByText(/at least 48 pixels on each side\.$/)).toBeTruthy()
  })

  it('refuses a file that isn’t a JPG or PNG before anything is sent', async () => {
    await open()
    pick(new File(['x'], 'logo.webp', { type: 'image/webp' }))
    expect(await screen.findByText(/logo.webp: only JPEG, PNG files/)).toBeTruthy()
    expect(
      (screen.getByRole('button', { name: 'Save changes' }) as HTMLButtonElement).disabled,
    ).toBe(true)
  })

  it('removes the saved logo with Remove, and only then', async () => {
    const server = await open({ logoUrl: '/old.png' })
    // The service answers without a body.
    server.answer('DELETE /providers/me/logo', undefined)
    press('Remove logo')
    expect(server.calls('DELETE /providers/me/logo')).toHaveLength(0)
    press('Save changes')
    await waitFor(() => expect(server.calls('DELETE /providers/me/logo')).toHaveLength(1))
    expect(await screen.findByText('Saved just now')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Upload logo' })).toBeTruthy()
  })
})

describe('D-05 country of residence', () => {
  const tooSoon = new Failure(409, {
    detail: 'Country of residence can only be changed once every two months',
    code: 'COUNTRY_CHANGE_COOLDOWN',
    nextAllowedAt: '2027-02-20T03:00:00Z',
  })

  async function saveKorea() {
    await waitFor(() => expect(field(/Country of residence/).disabled).toBe(false))
    type(/Country of residence/, 'KR')
    press('Save changes')
    const question = await dialog(/^Change your country to/)
    press('Save and move', question)
    return question
  }

  it('moves the account and shows it as saved', async () => {
    const server = await open()
    server.answer(COUNTRY, { ...sakura, countryCode: 'KR' })
    await saveKorea()
    expect(await screen.findByText('Saved just now')).toBeTruthy()
    expect(server.calls(COUNTRY)[0].body).toEqual({ countryCode: 'KR' })
    expect(server.calls(SAVE)).toHaveLength(0)
  })

  it('says under the field when the country can be changed again', async () => {
    const server = await open()
    server.answer(COUNTRY, tooSoon)
    await saveKorea()
    const message = await screen.findByText(/the next change is possible on/i)
    expect(message.textContent).toMatch(/20 Feb(ruary)? 2027/)
    expect(message.textContent).not.toMatch(/other changes/)
    expect(field(/Country of residence/).getAttribute('aria-invalid')).toBe('true')
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: /^Change your country to/ })).toBeNull(),
    )
    type(/Country of residence/, 'JP')
    expect(screen.queryByText(/the next change is possible on/i)).toBeNull()
    expect(field(/Country of residence/).getAttribute('aria-invalid')).not.toBe('true')
  })

  it('says the other changes are saved when only the move was refused', async () => {
    const server = await open()
    server.answer(COUNTRY, tooSoon)
    type(/Company name/, 'Sakura Stay Namba')
    await saveKorea()
    expect(await screen.findByText(/^Your other changes are saved\./)).toBeTruthy()
    expect(field(/Company name/).value).toBe('Sakura Stay Namba')
  })

  it('tries only the move again when the fields and logo already got through', async () => {
    const server = await open()
    server.answer(LOGO, { ...sakura, companyName: 'Sakura Stay Namba', logoUrl: '/logo.png' })
    server.answer(COUNTRY, new Failure(503))
    type(/Company name/, 'Sakura Stay Namba')
    pick(new File(['x'], 'logo.png', { type: 'image/png' }))
    const question = await saveKorea()
    expect(
      await within(question).findByText(/other changes are saved, but your account wasn’t moved/),
    ).toBeTruthy()

    server.answer(COUNTRY, { ...sakura, companyName: 'Sakura Stay Namba', countryCode: 'KR' })
    press('Save and move', question)
    expect(await screen.findByText('Saved just now')).toBeTruthy()
    expect(server.calls(COUNTRY)).toHaveLength(2)
    expect(server.calls(SAVE)).toHaveLength(1)
    expect(server.calls(LOGO)).toHaveLength(1)
  })

  it('doesn’t claim nothing changed when the answer never came', async () => {
    const server = await open()
    server.answer(COUNTRY, OFFLINE)
    const question = await saveKorea()
    expect(await within(question).findByText(/can’t tell if your account moved/)).toBeTruthy()
  })
})

describe('D-08 change password', () => {
  async function openPassword() {
    const server = await open()
    press('Change password')
    return { server, form: await dialog('Change password') }
  }
  const fill = (current: string, next: string, repeat = next) => {
    type('Current password *', current)
    type('New password *', next)
    type('Repeat new password *', repeat)
  }

  it('changes it, closes, and says so without keeping the password on the page', async () => {
    const { server, form } = await openPassword()
    server.answer(PASSWORD, undefined)
    fill('Old-pass1', 'New-pass1')
    press('Change password', form)
    expect(await screen.findByText('Password changed')).toBeTruthy()
    expect(server.calls(PASSWORD)[0].body).toMatchObject({
      currentPassword: 'Old-pass1',
      newPassword: 'New-pass1',
    })
    expect(screen.queryByDisplayValue('New-pass1')).toBeNull()
  })

  it('sends nothing when the rules aren’t met or the two don’t match', async () => {
    const { server, form } = await openPassword()
    fill('Old-pass1', 'short', 'shorter')
    press('Change password', form)
    expect(within(form).getByText(/meets all four rules/)).toBeTruthy()
    expect(within(form).getByText('The two new passwords don’t match.')).toBeTruthy()
    expect(server.calls(PASSWORD)).toHaveLength(0)
  })

  it('marks the current password when it is wrong, and lets go once it is retyped', async () => {
    slowComputer()
    const { server, form } = await openPassword()
    server.answer(
      PASSWORD,
      new Failure(400, { errors: [{ field: 'currentPassword', message: 'Invalid value' }] }),
    )
    fill('Wrong-pass1', 'New-pass1')
    press('Change password', form)
    expect(await within(form).findByText('That isn’t your current password.')).toBeTruthy()
    await waitFor(() => expect(document.activeElement).toBe(field('Current password *')))
    type('Current password *', 'Old-pass1')
    expect(within(form).queryByText('That isn’t your current password.')).toBeNull()
  })

  it.each([
    ['429', new Failure(429)],
    ['503', new Failure(503)],
    ['no connection', OFFLINE],
  ])('doesn’t blame the current password for a brief failure (%s)', async (_, failure) => {
    const { server, form } = await openPassword()
    server.answer(PASSWORD, failure)
    fill('Old-pass1', 'New-pass1')
    press('Change password', form)
    expect(await within(form).findByText(/Try again in a moment/)).toBeTruthy()
    expect(errorIsAtTheButtons(/Try again in a moment/, 'Change password')).toBe(true)
    expect(within(form).queryByText('That isn’t your current password.')).toBeNull()
  })
})

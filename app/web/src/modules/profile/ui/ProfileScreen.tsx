import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useBlocker, useLocation } from 'react-router'
import { ConfirmDialog, useConfirmDialog } from '@/headless/ConfirmDialog'
import { callingCodes, phoneDigits, splitPhone, toE164 } from '@/modules/auth'
import { PartnerNetworkSummary } from '@/modules/subscription'
import {
  Alert,
  Button,
  InlineNote,
  LoadingText,
  PageHeader,
  PencilIcon,
  SelectField,
  TextField,
  ValueBox,
} from '@/shared/ui'
import {
  useChangeCountry,
  useCountries,
  useProfile,
  useSaveProfile,
  type LogoChange,
  type MoveError,
  type SaveError,
} from '../hooks/useProfile'
import type { Profile, ProfileUpdate, ProviderCategory } from '../services/profileService'
import { LogoField } from './LogoField'
import { PasswordDialog } from './PasswordDialog'
import styles from './ProfileScreen.module.css'
import {
  ADDRESS_MAX,
  categories,
  COMPANY_MAX,
  serverFieldErrors,
  validateProfile,
  type ProfileFieldErrors,
} from './rules'

const DESCRIPTION = 'Your business details, how to reach you, and how you sign in.'

/** W-09: the provider's profile (PP-PROFILE-S01, M01) with D-05 and D-08. */
export function ProfileScreen() {
  const profile = useProfile()

  if (profile.isPending)
    return (
      <div className={styles.column}>
        <PageHeader title="Profile" description={DESCRIPTION} />
        <LoadingText>Loading your profile…</LoadingText>
      </div>
    )
  // Only when it never loaded: a failed refresh must not take the form, and what was typed in it, off the screen.
  if (profile.isLoadingError)
    return (
      <div className={styles.column}>
        <PageHeader title="Profile" description={DESCRIPTION} />
        <Alert
          tone="error"
          action={
            <Button variant="secondary" size="small" onClick={() => void profile.refetch()}>
              Try again
            </Button>
          }
        >
          Couldn’t load your profile.
        </Alert>
      </div>
    )
  return <ProfileForm key={profile.data.id} profile={profile.data} />
}

function ProfileForm({ profile }: { profile: Profile }) {
  const { save, saving } = useSaveProfile()
  const { change: moveAccount, changing } = useChangeCountry()
  const countries = useCountries()
  const discard = useConfirmDialog()
  const move = useConfirmDialog()
  const formRef = useRef<HTMLFormElement>(null)
  const google = profile.authMethod === 'SSO'
  // The provider this form was opened for (a new form opens for another provider). Fixed for the form's life,
  // so a save can't carry on for someone signed in later.
  const [owner] = useState(profile.id)

  // The saved values the form starts from; replaced after each save.
  const [saved, setSaved] = useState(profile)
  const [companyName, setCompanyName] = useState(profile.companyName)
  const [category, setCategory] = useState<ProviderCategory | ''>(profile.category ?? '')
  // The phone field picks a country (several share +1, +44 …); the saved number starts with its calling code.
  const [startPhone] = useState(() => splitPhone(profile.phone, profile.countryCode))
  const [dialCountry, setDialCountry] = useState(startPhone.country)
  const dialCode = callingCodes.find((c) => c.country === dialCountry)?.code ?? ''
  const [phoneNumber, setPhoneNumber] = useState(startPhone.number)
  const [address, setAddress] = useState(profile.address)
  // Country of residence is the account's shard key: changing it moves the account, so Save asks first (round 26 2B).
  const [country, setCountry] = useState(profile.countryCode)
  const [logo, setLogo] = useState<LogoChange>({ kind: 'keep' })
  // Remounts the logo field so it starts again from the saved logo.
  const [logoKey, setLogoKey] = useState(0)

  const [tried, setTried] = useState(false)
  const [failedAttempts, setFailedAttempts] = useState(0)
  const [serverErrors, setServerErrors] = useState<ProfileFieldErrors>({})
  const [saveError, setSaveError] = useState<string | null>(null)
  const [savedAt, setSavedAt] = useState<string | null>(null)

  const [passwordOpen, setPasswordOpen] = useState(false)
  const [passwordChanged, setPasswordChanged] = useState(false)

  // A server error (e.g. phone already used) goes away once that field is edited.
  const clearServerError = (key: keyof ProfileFieldErrors) =>
    setServerErrors((current) => {
      const next = { ...current }
      delete next[key]
      return next
    })

  const fields = { companyName, category, dialCode, phoneNumber, address }
  const errors: ProfileFieldErrors = {
    ...serverErrors,
    ...(tried ? validateProfile(fields) : {}),
  }

  // A number nobody touched is sent back exactly as it is saved: it is also a way to sign in.
  const savedPhone = splitPhone(saved.phone)
  const samePhone =
    dialCode === savedPhone.dialCode && phoneDigits(phoneNumber) === savedPhone.number
  const update: ProfileUpdate = {
    companyName: companyName.trim(),
    category: category || null,
    phone: samePhone ? saved.phone : toE164(dialCode, phoneNumber),
    address: address.trim(),
  }
  const startOf = (p: Profile): ProfileUpdate => ({
    companyName: p.companyName,
    category: p.category,
    phone: p.phone,
    address: p.address,
  })
  const fieldsChanged =
    JSON.stringify(update) !== JSON.stringify(startOf(saved)) || logo.kind !== 'keep'
  const countryChanged = country !== saved.countryCode
  const dirty = fieldsChanged || countryChanged
  const nameOf = (code: string) =>
    countries.data?.find((c) => c.code === code)?.name ??
    new Intl.DisplayNames('en', { type: 'region' }).of(code) ??
    code

  const resetTo = (p: Profile, { keepLogo = false } = {}) => {
    setCompanyName(p.companyName)
    setCategory(p.category ?? '')
    const phone = splitPhone(p.phone, p.countryCode)
    setDialCountry(phone.country)
    setPhoneNumber(phone.number)
    setAddress(p.address)
    setCountry(p.countryCode)
    if (!keepLogo) setLogo({ kind: 'keep' })
    setTried(false)
    setServerErrors({})
    setSaveError(null)
  }

  // After a save with errors, put the receptionist on the first field that needs fixing.
  useEffect(() => {
    if (failedAttempts)
      formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [failedAttempts])

  // The getting-started list on Bookings links straight to the category (/profile#category).
  const { hash } = useLocation()
  useEffect(() => {
    if (hash === '#category') formRef.current?.querySelector<HTMLElement>(hash)?.focus()
  }, [hash])

  // Leaving with unsaved changes asks first, as every form does.
  const blocker = useBlocker(() => dirty && !saving)
  const blockerRef = useRef(blocker)
  useEffect(() => {
    blockerRef.current = blocker
  })
  const { open: askDiscard } = discard
  useEffect(() => {
    if (blocker.state !== 'blocked') return
    askDiscard({
      title: 'Discard your changes?',
      message: 'Your profile stays as it was before you started editing.',
      confirmLabel: 'Discard changes',
      cancelLabel: 'Keep editing',
      danger: true,
      onConfirm: () => blockerRef.current.proceed?.(),
      onCancel: () => blockerRef.current.reset?.(),
    })
  }, [blocker.state, askDiscard])
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const cancel = () =>
    askDiscard({
      title: 'Discard your changes?',
      message: 'Your profile goes back to what was last saved.',
      confirmLabel: 'Discard changes',
      cancelLabel: 'Keep editing',
      danger: true,
      onConfirm: () => {
        resetTo(saved)
        setLogoKey((k) => k + 1)
      },
    })
  /** Field errors from the server go under their fields; anything else is a message. Returns false if handled. */
  const showError = (e: unknown) => {
    const found: ProfileFieldErrors =
      e instanceof Error && (e as MoveError).refused
        ? { countryCode: e.message }
        : serverFieldErrors(e instanceof Error ? e.cause : undefined)
    if (!Object.keys(found).length) return true
    setServerErrors(found)
    setFailedAttempts((n) => n + 1)
    return false
  }

  /**
   * Saves the fields and logo (if changed), then moves the account (if the country changed). Every step acts
   * for the provider this form was opened for: if they sign out (or another provider signs in) part-way, the
   * steps not sent yet are dropped. `done` lasts for one press of Save: trying again in the move question doesn't
   * repeat the fields and logo that already got through.
   */
  const saveAll = async (done: { fields: boolean }) => {
    const target = country
    if (fieldsChanged && !done.fields) {
      let next: Profile
      try {
        next = await save(update, logo, owner)
      } catch (e) {
        // The fields got through but the logo didn't: they count as saved; the logo stays to retry.
        const partial = (e as SaveError).saved
        if (partial) {
          setSaved(partial)
          resetTo(partial, { keepLogo: true })
          setCountry(target)
        }
        throw e
      }
      setSaved(next)
      resetTo(next)
      setCountry(target)
      setLogoKey((k) => k + 1)
      done.fields = true
    }
    if (target !== saved.countryCode) {
      const moved = await moveAccount(target, owner, done.fields)
      setSaved(moved)
      resetTo(moved)
    }
    setSavedAt(new Date().toISOString())
  }

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setSaveError(null)
    setServerErrors({})
    setTried(true)
    if (Object.keys(validateProfile(fields)).length) {
      setFailedAttempts((n) => n + 1)
      return
    }
    const done = { fields: false }
    if (countryChanged) {
      const name = nameOf(country)
      move.open({
        title: `Change your country to ${name}?`,
        message:
          'We store each account by its country of residence, so saving moves your account to match. It takes a few seconds. You stay signed in, your email and phone still sign you in, and branches, rooms and bookings don’t change. You can’t change it again for two months.',
        confirmLabel: 'Save and move',
        cancelLabel: 'Keep editing',
        onConfirm: async () => {
          try {
            await saveAll(done)
          } catch (e) {
            // Field errors close the question and show under the fields; other problems stay in it.
            if (showError(e)) throw e
          }
        },
      })
      return
    }
    try {
      await saveAll(done)
    } catch (e) {
      if (showError(e))
        setSaveError(e instanceof Error ? e.message : 'Could not save your profile.')
    }
  }

  return (
    <div className={styles.column}>
      <PageHeader title="Profile" description={DESCRIPTION} />

      <form ref={formRef} className={styles.form} onSubmit={onSubmit} noValidate>
        <section className={styles.section} aria-labelledby="profile-business">
          <h2 id="profile-business">Business</h2>
          <p className={styles.hint}>Fields marked * are required.</p>
          <LogoField
            key={logoKey}
            logoUrl={saved.logoUrl}
            companyName={saved.companyName}
            onChange={setLogo}
          />
          <div className={styles.grid}>
            <TextField
              label="Company name"
              value={companyName}
              counter={COMPANY_MAX}
              autoComplete="organization"
              onChange={(e) => {
                setCompanyName(e.target.value)
                clearServerError('companyName')
              }}
              error={errors.companyName}
              required
            />
            <SelectField
              id="category"
              label="Category"
              value={category}
              hint="Customers can filter rooms by it."
              error={errors.category}
              onChange={(e) => {
                setCategory(e.target.value as ProviderCategory)
                clearServerError('category')
              }}
              required
            >
              <option value="">Choose a category</option>
              {categories.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </SelectField>
          </div>
          {/* Where the business is: its address and its country of residence (PROVIDER_PROFILE, PROVIDER_ACCOUNT). */}
          <TextField
            label="Address"
            value={address}
            counter={ADDRESS_MAX}
            autoComplete="street-address"
            placeholder="e.g. 2-14-7 Namba, Chuo-ku, Osaka 542-0076"
            onChange={(e) => {
              setAddress(e.target.value)
              clearServerError('address')
            }}
            error={errors.address}
            required
          />
          <SelectField
            label="Country of residence"
            value={country}
            disabled={!countries.data}
            hint={
              countryChanged
                ? 'Saving moves your account to match its new country. You stay signed in, and branches, rooms and bookings don’t change.'
                : countries.isError
                  ? 'Couldn’t load the list of countries. Reload the page to change it.'
                  : 'Where your business is based. It can differ from your phone’s calling code and from where your branches are.'
            }
            error={errors.countryCode}
            onChange={(e) => {
              setCountry(e.target.value)
              clearServerError('countryCode')
            }}
            required
          >
            {countries.data ? null : <option value={country}>{nameOf(country)}</option>}
            {(countries.data ?? []).map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </SelectField>
        </section>

        <section className={styles.section} aria-labelledby="profile-contact">
          <h2 id="profile-contact">Contact</h2>
          <ValueBox
            label="Email"
            hint={
              google
                ? 'From your Google account, so it can’t be changed here.'
                : 'You sign in with this email. It can’t be changed.'
            }
          >
            {saved.email}
          </ValueBox>
          <fieldset className={styles.phone}>
            <legend className={styles.label}>
              Phone
              <span aria-hidden="true" className={styles.star}>
                {' '}
                *
              </span>
            </legend>
            <SelectField
              label="Calling code"
              value={dialCountry}
              className={styles.dial}
              onChange={(e) => setDialCountry(e.target.value)}
            >
              {callingCodes.map((c) => (
                <option key={c.country} value={c.country}>
                  {c.name} ({c.code})
                </option>
              ))}
            </SelectField>
            <TextField
              label="Number"
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              placeholder="e.g. 90 1234 5678"
              value={phoneNumber}
              hint={google ? undefined : 'You can sign in with this number too.'}
              onChange={(e) => {
                setPhoneNumber(e.target.value)
                clearServerError('phoneNumber')
              }}
              error={errors.phoneNumber}
              required
            />
          </fieldset>
        </section>

        <section className={styles.section} aria-labelledby="profile-sign-in">
          <h2 id="profile-sign-in">How you sign in</h2>
          {google ? (
            <p>You sign in with Google ({saved.email}). There’s no password for this account.</p>
          ) : (
            <ValueBox
              label="Password"
              secret
              action={
                <Button
                  type="button"
                  variant="quiet"
                  size="small"
                  onClick={() => setPasswordOpen(true)}
                  aria-label="Change password"
                >
                  <PencilIcon />
                  Change
                </Button>
              }
              hint={
                <>
                  Used with your email or phone to sign in.
                  {passwordChanged ? (
                    <>
                      {' '}
                      <InlineNote>Password changed</InlineNote>
                    </>
                  ) : null}
                </>
              }
            />
          )}
        </section>

        <section className={styles.section} aria-labelledby="profile-partner">
          {/* A card: it is the subscription's state, kept elsewhere, not a field of this form. */}
          <div className={styles.card}>
            <h2 id="profile-partner">Partner network</h2>
            <PartnerNetworkSummary />
          </div>
        </section>

        <div className={styles.saveBar}>
          {/* Next to the button that was pressed, so it is seen wherever the page is scrolled. */}
          {saveError ? (
            <div className={styles.saveError}>
              <Alert tone="error">{saveError}</Alert>
            </div>
          ) : null}
          <div className={styles.saveInner}>
            {dirty ? (
              // Underlined Cancel, the same in every form (Minh, 13 Dec).
              <Button type="button" variant="ghost" onClick={cancel} disabled={saving}>
                Cancel
              </Button>
            ) : null}
            <span className={styles.saveState}>
              {dirty ? 'Unsaved changes' : savedAt ? <InlineNote>Saved just now</InlineNote> : null}
            </span>
            <Button type="submit" busy={saving || changing} disabled={!dirty}>
              Save changes
            </Button>
          </div>
        </div>
      </form>

      <PasswordDialog
        open={passwordOpen}
        onClose={() => setPasswordOpen(false)}
        onChanged={() => {
          setPasswordOpen(false)
          setPasswordChanged(true)
        }}
      />
      <ConfirmDialog state={discard} />
      <ConfirmDialog state={move} />
    </div>
  )
}

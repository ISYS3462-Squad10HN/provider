import { useMutation } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link } from 'react-router'
import { fieldErrors, HttpError, isUnavailable } from '@/shared/http/httpClient'
import { Alert, Button, MailPicture, MessagePage, SelectField, TextField } from '@/shared/ui'
import { useCountries } from '../hooks/useGoogleSignIn'
import { registrationDemoEnabled, registrationService } from '../services/registrationService'
import { PasswordRules } from './PasswordRules'
import { RegistrationCard } from './RegistrationCard'
import { ResendActivation } from './ResendActivation'
import { ADDRESS_MAX, COMPANY_MAX } from './completeSignUpRules'
import { callingCodes, passwordMeetsRules, toE164, validateEmail, validatePhone } from './rules'
import styles from './RegisterForm.module.css'

const initialFields = {
  companyName: '',
  address: '',
  countryCode: '',
  email: '',
  dialCountry: '',
  phoneNumber: '',
  password: '',
  repeatPassword: '',
}
type Field = keyof typeof initialFields
type FieldErrors = Partial<Record<Field, string>>
function validate(values: typeof initialFields, dialCode: string): FieldErrors {
  const errors: FieldErrors = {}
  if (!values.companyName.trim()) errors.companyName = 'Enter your company name.'
  else if (values.companyName.trim().length > COMPANY_MAX)
    errors.companyName = `Use ${COMPANY_MAX} characters or fewer.`
  if (!values.address.trim()) errors.address = 'Enter your address.'
  else if (values.address.trim().length > ADDRESS_MAX)
    errors.address = `Use ${ADDRESS_MAX} characters or fewer.`
  if (!values.countryCode) errors.countryCode = 'Choose your country of residence.'
  const emailError = validateEmail(values.email)
  if (emailError) errors.email = emailError
  if (!dialCode) errors.dialCountry = 'Choose a country calling code.'
  else {
    const phoneError = validatePhone(dialCode, values.phoneNumber)
    if (phoneError) errors.phoneNumber = phoneError
  }
  if (!passwordMeetsRules(values.password)) {
    errors.password =
      'Use at least 8 characters, one number, one capital and one special character.'
  }
  if (!values.repeatPassword || values.repeatPassword !== values.password) {
    errors.repeatPassword = 'Repeat the same password.'
  }
  return errors
}

const serverFields: Partial<Record<string, [Field, string]>> = {
  companyName: ['companyName', 'Check the company name.'],
  address: ['address', 'Check the address.'],
  countryCode: ['countryCode', 'Choose your country of residence.'],
  email: ['email', 'Enter a valid email address.'],
  phone: ['phoneNumber', 'Check the phone number and its calling code.'],
  password: ['password', 'Check the password requirements below.'],
  repeatPassword: ['repeatPassword', 'Repeat the same password.'],
}

function registrationFieldErrors(error: unknown): FieldErrors {
  if (!(error instanceof HttpError) || (error.status !== 400 && error.status !== 409)) return {}
  const errors: FieldErrors = {}
  for (const name of Object.keys(fieldErrors(error))) {
    if (error.status === 409) {
      if (name === 'email') errors.email = 'Another account already uses this email.'
      if (name === 'phone') errors.phoneNumber = 'Another account already uses this phone number.'
    } else if (Object.hasOwn(serverFields, name)) {
      const field = serverFields[name]
      if (field) errors[field[0]] = field[1]
    }
  }
  return errors
}

function registrationErrorMessage(error: unknown): string {
  if (error instanceof HttpError && error.status === 429)
    return 'Too many requests. Wait a moment and try again.'
  if (isUnavailable(error))
    return 'Registration is temporarily unavailable. Your details are still here. Try again in a minute.'
  if (error instanceof HttpError && error.status === 409)
    return 'Another account already uses this email or phone number.'
  return 'Registration couldn’t be completed. Your details are still here. Try again.'
}

export function RegisterForm() {
  const [values, setValues] = useState(initialFields)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [attempts, setAttempts] = useState(0)
  const [receipt, setReceipt] = useState<{ email: string; previewToken?: string }>()
  const formRef = useRef<HTMLFormElement>(null)
  const countries = useCountries()
  const register = useMutation({ mutationFn: registrationService.register, gcTime: 0 })

  useEffect(() => {
    if (attempts) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [attempts])

  const field = (name: Field) => ({
    name,
    value: values[name],
    error: errors[name],
    required: true,
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      const value = event.target.value
      setValues((current) => ({ ...current, [name]: value }))
      setErrors((current) => ({ ...current, [name]: undefined }))
      if (register.isError) register.reset()
    },
  })

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (register.isPending || !countries.data) return
    const dialCode = callingCodes.find(({ country }) => country === values.dialCountry)?.code ?? ''
    const found = validate(values, dialCode)
    setErrors(found)
    if (Object.keys(found).length) {
      setAttempts((count) => count + 1)
      return
    }
    const email = values.email.trim()
    register.mutate(
      {
        companyName: values.companyName.trim(),
        address: values.address.trim(),
        countryCode: values.countryCode,
        email,
        phone: toE164(dialCode, values.phoneNumber),
        password: values.password,
        repeatPassword: values.repeatPassword,
      },
      {
        onSuccess: ({ previewToken }) => {
          setReceipt({ email, previewToken })
          setValues(initialFields)
          register.reset()
        },
        onError: (error) => {
          const errors = registrationFieldErrors(error)
          if (Object.keys(errors).length) {
            setErrors(errors)
            setAttempts((count) => count + 1)
          }
        },
      },
    )
  }

  if (receipt) {
    return (
      <MessagePage
        picture={<MailPicture size={64} />}
        title="Check your email"
        focusTitle
        action={<ResendActivation initialEmail={receipt.email} />}
      >
        {registrationDemoEnabled && receipt.previewToken ? (
          <Link
            to={{
              pathname: '/activate',
              search: new URLSearchParams({ token: receipt.previewToken }).toString(),
            }}
          >
            Open sample activation link
          </Link>
        ) : (
          <p>Check {receipt.email} for your activation link before signing in.</p>
        )}
      </MessagePage>
    )
  }

  return (
    <RegistrationCard title="Create a provider account">
      {registrationDemoEnabled ? <Alert>Sample registration. Use demo details.</Alert> : null}
      <form className={styles.form} ref={formRef} onSubmit={submit} noValidate>
        <fieldset className={styles.fields} disabled={register.isPending}>
          <TextField
            label="Company name"
            autoComplete="organization"
            counter={COMPANY_MAX}
            {...field('companyName')}
          />
          <TextField
            label="Address"
            autoComplete="street-address"
            counter={ADDRESS_MAX}
            {...field('address')}
          />
          <SelectField
            label="Country of residence"
            autoComplete="country"
            disabled={!countries.data}
            {...field('countryCode')}
          >
            <option value="">
              {countries.isPending ? 'Loading countries…' : 'Select a country'}
            </option>
            {countries.data?.map(({ code, name }) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </SelectField>
          {countries.isError ? (
            <Alert
              tone="error"
              action={
                <Button variant="secondary" size="small" onClick={() => void countries.refetch()}>
                  Try again
                </Button>
              }
            >
              Couldn’t load the country list.
            </Alert>
          ) : null}
          <TextField label="Email address" type="email" autoComplete="email" {...field('email')} />
          <div className={styles.phone}>
            <SelectField
              label="Calling code"
              autoComplete="tel-country-code"
              {...field('dialCountry')}
            >
              <option value="">Select code</option>
              {callingCodes.map(({ country, name, code }) => (
                <option key={country} value={country}>
                  {code} {name}
                </option>
              ))}
            </SelectField>
            <TextField
              label="Phone number"
              type="tel"
              autoComplete="tel-national"
              {...field('phoneNumber')}
            />
          </div>
          <TextField
            label="Password"
            type="password"
            autoComplete="new-password"
            below={<PasswordRules password={values.password} />}
            {...field('password')}
          />
          <TextField
            label="Repeat password"
            type="password"
            autoComplete="new-password"
            {...field('repeatPassword')}
          />
        </fieldset>
        {register.isError && !Object.values(errors).some(Boolean) ? (
          <Alert tone="error">{registrationErrorMessage(register.error)}</Alert>
        ) : null}
        <Button type="submit" variant="accent" disabled={!countries.data} busy={register.isPending}>
          Create account
        </Button>
      </form>
      <Link to="/sign-in">Already registered? Sign in</Link>
    </RegistrationCard>
  )
}

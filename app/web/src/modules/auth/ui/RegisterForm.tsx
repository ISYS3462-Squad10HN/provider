import { useMutation, useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link } from 'react-router'
import { fieldErrors } from '@/shared/http/httpClient'
import { Alert, Button, SelectField, TextField } from '@/shared/ui'
import { registrationDemoEnabled, registrationService } from '../services/registrationService'
import { RegistrationCard } from './RegistrationCard'
import { callingCodes, passwordMeetsRules, toE164, validateEmail, validatePhone } from './rules'
import styles from './RegisterForm.module.css'

const initialFields = {
  companyName: '',
  address: '',
  countryCode: '',
  email: '',
  dialCode: '',
  phoneNumber: '',
  password: '',
  repeatPassword: '',
}
type Field = keyof typeof initialFields
type FieldErrors = Partial<Record<Field, string>>
const dialCodes = [...new Set(callingCodes.map(({ code }) => code))].sort(
  (left, right) => Number(left) - Number(right),
)

function validate(values: typeof initialFields): FieldErrors {
  const errors: FieldErrors = {}
  if (!values.companyName.trim()) errors.companyName = 'Enter your company name.'
  if (!values.address.trim()) errors.address = 'Enter your address.'
  if (!values.countryCode) errors.countryCode = 'Choose your country of residence.'
  const emailError = validateEmail(values.email)
  if (emailError) errors.email = emailError
  if (!dialCodes.includes(values.dialCode)) errors.dialCode = 'Choose a calling code.'
  else {
    const phoneError = validatePhone(values.dialCode, values.phoneNumber)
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

export function RegisterForm() {
  const [values, setValues] = useState(initialFields)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [attempts, setAttempts] = useState(0)
  const [receipt, setReceipt] = useState<{ email: string; previewToken?: string }>()
  const formRef = useRef<HTMLFormElement>(null)
  const countries = useQuery({
    queryKey: ['registration-countries'],
    queryFn: registrationService.countries,
    staleTime: Infinity,
  })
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
    const found = validate(values)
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
        phone: toE164(values.dialCode, values.phoneNumber),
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
          const fromServer = fieldErrors(error)
          const errors: FieldErrors = {}
          for (const [name, message] of Object.entries(fromServer)) {
            const input = name === 'phone' ? 'phoneNumber' : name
            if (Object.hasOwn(initialFields, input)) errors[input as Field] = message
          }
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
      <RegistrationCard title="Check your email">
        <p>Activation is required before signing in with {receipt.email}.</p>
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
          <p>Open the activation link sent to your email to finish registration.</p>
        )}
        <Link to="/sign-in">Back to sign in</Link>
      </RegistrationCard>
    )
  }

  return (
    <RegistrationCard title="Create a provider account">
      {registrationDemoEnabled ? <Alert>Sample registration. Use demo details.</Alert> : null}
      <form className={styles.form} ref={formRef} onSubmit={submit} noValidate>
        <fieldset className={styles.fields} disabled={register.isPending}>
          <TextField label="Company name" autoComplete="organization" {...field('companyName')} />
          <TextField label="Address" autoComplete="street-address" {...field('address')} />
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
              {...field('dialCode')}
            >
              <option value="">Select code</option>
              {dialCodes.map((code) => (
                <option key={code} value={code}>
                  {code}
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
            hint="At least 8 characters, one number, one capital and one special character."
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
          <Alert tone="error">
            Registration couldn’t be completed. Your details are still here. Try again.
          </Alert>
        ) : null}
        <Button type="submit" variant="accent" disabled={!countries.data} busy={register.isPending}>
          Create account
        </Button>
      </form>
      <Link to="/sign-in">Already registered? Sign in</Link>
    </RegistrationCard>
  )
}

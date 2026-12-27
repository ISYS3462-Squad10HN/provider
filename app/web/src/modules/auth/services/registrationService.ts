import { urls } from '@/shared/config/urls'
import { httpClient } from '@/shared/http/httpClient'

export interface RegistrationRequest {
  companyName: string
  address: string
  countryCode: string
  email: string
  phone: string
  password: string
  repeatPassword: string
}

export interface RegistrationCountry {
  code: string
  name: string
}

export interface RegistrationReceipt {
  status: 'ACTIVATION_REQUIRED'
  previewToken?: string
}

// Only the development mock can expose a preview link.
export const registrationDemoEnabled =
  import.meta.env.DEV && import.meta.env.VITE_MOCK_API === 'true' && !import.meta.env.VITE_LIVE_API

export const registrationService = {
  countries: () => httpClient.get<RegistrationCountry[]>(urls.auth.countries),
  register: (request: RegistrationRequest) =>
    httpClient.post<RegistrationReceipt>(urls.auth.register, request),
  resend: (email: string) => httpClient.post<unknown>(urls.auth.resendActivation, { email }),
  activate: (activationToken: string) =>
    httpClient.post<void>(urls.auth.activation, { activationToken }),
}

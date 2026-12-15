import { urls } from '@/shared/config/urls'
import { httpClient } from '@/shared/http/httpClient'

export interface RegistrationRequest {
  companyName: string
  address: string
  countryCode: string
  email: string
  phone: string
  password: string
}

export interface RegistrationCountry {
  code: string
  name: string
}

export interface RegistrationReceipt {
  previewToken: string
}

// Enable the fixture flow in the development demo until #100 publishes its contract.
export const registrationDemoEnabled =
  import.meta.env.DEV && import.meta.env.VITE_MOCK_API === 'true'

export const registrationService = {
  countries: () => httpClient.get<RegistrationCountry[]>(urls.auth.countries),
  register: (request: RegistrationRequest) =>
    httpClient.post<RegistrationReceipt>(urls.auth.register, request),
  activate: (token: string) => httpClient.post<void>(urls.auth.activation, { token }),
}

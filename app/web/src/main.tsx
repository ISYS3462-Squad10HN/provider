import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router'
import { AppProviders } from './app/providers'
import { router } from './app/routes'
import './shared/styles/base.css'
import './index.css'

// Sample backend for working without the gateway (npm run dev:mock). Dropped from production builds.
if (import.meta.env.DEV && import.meta.env.VITE_MOCK_API === 'true') {
  const { installMockApi } = await import('./dev/mockApi')
  installMockApi()
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProviders>
      <RouterProvider router={router} />
    </AppProviders>
  </StrictMode>,
)

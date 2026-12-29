import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const gateway = env.VITE_GATEWAY_URL ?? 'http://localhost:8080'
  // The services' own addresses, until a gateway routes to them.
  const account = env.VITE_ACCOUNT_URL ?? gateway
  const catalogue = env.VITE_CATALOGUE_URL ?? env.VITE_PROPERTY_URL ?? gateway
  const booking = env.VITE_BOOKING_URL ?? gateway
  return {
    plugins: [react()],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    build: {
      rolldownOptions: {
        output: {
          // React, the router and TanStack Query change far less often than the app: their own file
          // stays cached in the browser across releases.
          codeSplitting: { groups: [{ name: 'libraries', test: /node_modules/ }] },
        },
      },
    },
    server: {
      // In development the gateway runs separately; /api calls are forwarded to it.
      proxy: {
        // The first match wins, so the service addresses come before /api.
        '/api/auth': { target: account, changeOrigin: true },
        '/api/providers': { target: account, changeOrigin: true },
        '/api/provider-logos': { target: account, changeOrigin: true },
        '/api/catalogue': { target: catalogue, changeOrigin: true },
        '/api/search': { target: catalogue, changeOrigin: true },
        '/api/branches': { target: catalogue, changeOrigin: true },
        '/api/cities': { target: catalogue, changeOrigin: true },
        '/api/rooms/archived': { target: catalogue, changeOrigin: true },
        '/api/bookings': { target: booking, changeOrigin: true },
        '/api': { target: gateway, changeOrigin: true },
        // Google sign-in pages of the account service (outside /api). xfwd keeps this address in its links,
        // so Google returns to the same origin.
        '/oauth2': { target: account, xfwd: true },
        '/login/oauth2': { target: account, xfwd: true },
      },
    },
  }
})

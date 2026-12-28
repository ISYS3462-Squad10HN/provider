import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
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
        '/api/search/': { target: env.VITE_PROPERTY_URL ?? env.VITE_GATEWAY_URL ?? 'http://localhost:8082', changeOrigin: true },
        '/api/rooms/archived': { target: env.VITE_PROPERTY_URL ?? env.VITE_GATEWAY_URL ?? 'http://localhost:8082', changeOrigin: true },
        '/api/bookings': { target: env.VITE_BOOKING_URL ?? env.VITE_GATEWAY_URL ?? 'http://localhost:8083', changeOrigin: true },
        '/api/branches': { target: env.VITE_PROPERTY_URL ?? env.VITE_GATEWAY_URL ?? 'http://localhost:8082', changeOrigin: true },
        '/api/catalogue/': { target: env.VITE_PROPERTY_URL ?? env.VITE_GATEWAY_URL ?? 'http://localhost:8082', changeOrigin: true },
        '/api/cities': { target: env.VITE_PROPERTY_URL ?? env.VITE_GATEWAY_URL ?? 'http://localhost:8082', changeOrigin: true },
        '/api': { target: env.VITE_GATEWAY_URL ?? 'http://localhost:8080', changeOrigin: true },
        // Google sign-in pages of the account service (outside /api). xfwd keeps this address in its links,
        // so Google returns to the same origin.
        '/oauth2': { target: env.VITE_GATEWAY_URL ?? 'http://localhost:8080', xfwd: true },
        '/login/oauth2': { target: env.VITE_GATEWAY_URL ?? 'http://localhost:8080', xfwd: true },
      },
    },
  }
})

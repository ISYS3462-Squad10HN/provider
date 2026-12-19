import { createBrowserRouter, Navigate } from 'react-router'
import { ArchivedRoomsPage } from '@/pages/ArchivedRoomsPage'
import { BookingsPage } from '@/pages/BookingsPage'
import { BranchPage } from '@/pages/BranchPage'
import { CataloguePage } from '@/pages/CataloguePage'
import { CheckoutReturnPage } from '@/pages/CheckoutReturnPage'
import { CompleteSignUpPage } from '@/pages/CompleteSignUpPage'
import { DiscountsPage } from '@/pages/DiscountsPage'
import { GoogleCallbackPage } from '@/pages/GoogleCallbackPage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { ProfilePage } from '@/pages/ProfilePage'
import { ProviderRoomsPage } from '@/pages/ProviderRoomsPage'
import { RatingsPage } from '@/pages/RatingsPage'
import { RoomEditPage } from '@/pages/RoomEditPage'
import { RoomNewPage } from '@/pages/RoomNewPage'
import { RoomSearchPage } from '@/pages/RoomSearchPage'
import { RegisterPage } from '@/pages/RegisterPage'
import { SignInPage } from '@/pages/SignInPage'
import { SubscriptionPage } from '@/pages/SubscriptionPage'
import { AppShell } from './AppShell'
import { RequireAuth } from './RequireAuth'

// Route config: URL → page.
export const router = createBrowserRouter([
  { path: '/sign-in', element: <SignInPage /> },
  { path: '/register', element: <RegisterPage /> },
  // Google sign-in returns here with a ticket (ACCOUNT_FRONTEND_CALLBACK in the account service).
  { path: '/auth/callback', element: <GoogleCallbackPage /> },
  // F-05: a new Google provider adds the details Google didn't give.
  { path: '/register/complete', element: <CompleteSignUpPage /> },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <AppShell />,
        children: [
          { index: true, element: <Navigate to="/bookings" replace /> },
          { path: 'bookings', element: <BookingsPage /> },
          { path: 'bookings/:bookingId', element: <BookingsPage /> },
          { path: 'branches', element: <CataloguePage /> },
          { path: 'branches/archived', element: <ArchivedRoomsPage /> },
          { path: 'branches/:branchId', element: <BranchPage /> },
          { path: 'branches/:branchId/rooms/new', element: <RoomNewPage /> },
          { path: 'branches/:branchId/rooms/:roomId/edit', element: <RoomEditPage /> },
          { path: 'room-search', element: <RoomSearchPage /> },
          { path: 'room-search/providers/:providerId', element: <ProviderRoomsPage /> },
          { path: 'discounts', element: <DiscountsPage /> },
          { path: 'discounts/:packageId', element: <DiscountsPage /> },
          { path: 'ratings', element: <RatingsPage /> },
          { path: 'profile', element: <ProfilePage /> },
          { path: 'subscription', element: <SubscriptionPage /> },
          { path: 'subscription/return', element: <CheckoutReturnPage /> },
        ],
      },
    ],
  },
  // Token sheet: development builds only (the import is dropped from production builds).
  ...(import.meta.env.DEV
    ? [
        {
          path: '/dev/tokens',
          lazy: async () => ({ Component: (await import('@/dev/TokenSheetPage')).TokenSheetPage }),
        },
        {
          // Stands in for Stripe's receipt page (the Receipt links in W-10's payments).
          path: '/dev/receipt',
          lazy: async () => ({
            Component: (await import('@/dev/SampleReceiptPage')).SampleReceiptPage,
          }),
        },
        {
          // Stands in for Google's sign-in pages when the sample backend runs.
          path: '/dev/google',
          lazy: async () => ({
            Component: (await import('@/dev/SampleGooglePage')).SampleGooglePage,
          }),
        },
        {
          // Stands in for Stripe's payment page when the sample backend runs (npm run dev:mock).
          path: '/dev/checkout',
          lazy: async () => ({
            Component: (await import('@/dev/SampleCheckoutPage')).SampleCheckoutPage,
          }),
        },
      ]
    : []),
  { path: '*', element: <NotFoundPage /> },
])

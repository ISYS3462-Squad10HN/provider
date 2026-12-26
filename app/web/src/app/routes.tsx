import { createBrowserRouter, Navigate, type RouteObject } from 'react-router'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { SignInPage } from '@/pages/SignInPage'
import { AppShell } from './AppShell'
import { page } from './latePage'
import { RequireAuth } from './RequireAuth'
import { RouteError } from './RouteError'

const bookings = page(
  () => import('@/pages/BookingsPage'),
  (m) => m.BookingsPage,
)
const discounts = page(
  () => import('@/pages/DiscountsPage'),
  (m) => m.DiscountsPage,
)

// Route config: URL → page.
const pages: RouteObject[] = [
  { path: '/sign-in', element: <SignInPage /> },
  {
    path: '/activate',
    lazy: page(
      () => import('@/pages/ActivatePage'),
      (m) => m.ActivatePage,
    ),
  },
  {
    path: '/register',
    lazy: page(
      () => import('@/pages/RegisterPage'),
      (m) => m.RegisterPage,
    ),
  },
  // Google sign-in returns here with a ticket (ACCOUNT_FRONTEND_CALLBACK in the account service).
  {
    path: '/auth/callback',
    lazy: page(
      () => import('@/pages/GoogleCallbackPage'),
      (m) => m.GoogleCallbackPage,
    ),
  },
  // F-05: a new Google provider adds the details Google didn't give.
  {
    path: '/register/complete',
    lazy: page(
      () => import('@/pages/CompleteSignUpPage'),
      (m) => m.CompleteSignUpPage,
    ),
  },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <AppShell />,
        children: [
          {
            // The menu stays when one screen fails.
            errorElement: <RouteError inShell />,
            children: [
              { index: true, element: <Navigate to="/bookings" replace /> },
              { path: 'bookings', lazy: bookings },
              { path: 'bookings/:bookingId', lazy: bookings },
              {
                path: 'branches',
                lazy: page(
                  () => import('@/pages/CataloguePage'),
                  (m) => m.CataloguePage,
                ),
              },
              {
                path: 'branches/archived',
                lazy: page(
                  () => import('@/pages/ArchivedRoomsPage'),
                  (m) => m.ArchivedRoomsPage,
                ),
              },
              {
                path: 'branches/:branchId',
                lazy: page(
                  () => import('@/pages/BranchPage'),
                  (m) => m.BranchPage,
                ),
              },
              {
                path: 'branches/:branchId/rooms/new',
                lazy: page(
                  () => import('@/pages/RoomNewPage'),
                  (m) => m.RoomNewPage,
                ),
              },
              {
                path: 'branches/:branchId/rooms/:roomId/edit',
                lazy: page(
                  () => import('@/pages/RoomEditPage'),
                  (m) => m.RoomEditPage,
                ),
              },
              {
                path: 'room-search',
                lazy: page(
                  () => import('@/pages/RoomSearchPage'),
                  (m) => m.RoomSearchPage,
                ),
              },
              {
                path: 'room-search/providers/:providerId',
                lazy: page(
                  () => import('@/pages/ProviderRoomsPage'),
                  (m) => m.ProviderRoomsPage,
                ),
              },
              { path: 'discounts', lazy: discounts },
              { path: 'discounts/:packageId', lazy: discounts },
              {
                path: 'ratings',
                lazy: page(
                  () => import('@/pages/RatingsPage'),
                  (m) => m.RatingsPage,
                ),
              },
              {
                path: 'profile',
                lazy: page(
                  () => import('@/pages/ProfilePage'),
                  (m) => m.ProfilePage,
                ),
              },
              {
                path: 'subscription',
                lazy: page(
                  () => import('@/pages/SubscriptionPage'),
                  (m) => m.SubscriptionPage,
                ),
              },
              {
                path: 'subscription/return',
                lazy: page(
                  () => import('@/pages/CheckoutReturnPage'),
                  (m) => m.CheckoutReturnPage,
                ),
              },
            ],
          },
        ],
      },
    ],
  },
  // Token sheet: development builds only (the import is dropped from production builds).
  ...(import.meta.env.DEV
    ? [
        {
          path: '/dev/tokens',
          lazy: page(
            () => import('@/dev/TokenSheetPage'),
            (m) => m.TokenSheetPage,
          ),
        },
        {
          // Stands in for Stripe's receipt page (the Receipt links in W-10's payments).
          path: '/dev/receipt',
          lazy: page(
            () => import('@/dev/SampleReceiptPage'),
            (m) => m.SampleReceiptPage,
          ),
        },
        {
          // Stands in for Google's sign-in pages when the sample backend runs.
          path: '/dev/google',
          lazy: page(
            () => import('@/dev/SampleGooglePage'),
            (m) => m.SampleGooglePage,
          ),
        },
        {
          // Stands in for Stripe's payment page when the sample backend runs (npm run dev:mock).
          path: '/dev/checkout',
          lazy: page(
            () => import('@/dev/SampleCheckoutPage'),
            (m) => m.SampleCheckoutPage,
          ),
        },
      ]
    : []),
  { path: '*', element: <NotFoundPage /> },
]

// Around every page, so a crash or a page that can't load never ends on the router's bare error text.
export const routes: RouteObject[] = [{ errorElement: <RouteError />, children: pages }]

export const router = createBrowserRouter(routes)

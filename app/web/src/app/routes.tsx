import { createBrowserRouter, Navigate } from 'react-router'
import { BookingsPage } from '@/pages/BookingsPage'
import { CataloguePage } from '@/pages/CataloguePage'
import { DiscountsPage } from '@/pages/DiscountsPage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { ProfilePage } from '@/pages/ProfilePage'
import { RatingsPage } from '@/pages/RatingsPage'
import { RegisterPage } from '@/pages/RegisterPage'
import { SignInPage } from '@/pages/SignInPage'
import { SubscriptionPage } from '@/pages/SubscriptionPage'
import { AppShell } from './AppShell'
import { RequireAuth } from './RequireAuth'

// Route config: URL → page.
export const router = createBrowserRouter([
  { path: '/sign-in', element: <SignInPage /> },
  { path: '/register', element: <RegisterPage /> },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <AppShell />,
        children: [
          { index: true, element: <Navigate to="/bookings" replace /> },
          { path: 'bookings', element: <BookingsPage /> },
          { path: 'catalogue', element: <CataloguePage /> },
          { path: 'discounts', element: <DiscountsPage /> },
          { path: 'ratings', element: <RatingsPage /> },
          { path: 'profile', element: <ProfilePage /> },
          { path: 'subscription', element: <SubscriptionPage /> },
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
      ]
    : []),
  { path: '*', element: <NotFoundPage /> },
])

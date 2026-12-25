import type { ComponentType } from 'react'
import { matchRoutes } from 'react-router'
import { describe, expect, it } from 'vitest'
import { AppShell } from './AppShell'
import { RequireAuth } from './RequireAuth'
import { router } from './routes'

type Lazy = () => Promise<{ Component: ComponentType }>

async function opens(address: string) {
  const matches = matchRoutes(router.routes, address) ?? []
  const elements = matches.map((m) => (m.route.element as { type?: unknown } | undefined)?.type)
  const { route } = matches[matches.length - 1]
  const page = route.lazy
    ? (await (route.lazy as unknown as Lazy)()).Component
    : (route.Component ?? elements[elements.length - 1])
  return {
    page: (page as { name: string }).name,
    // Behind the sign-in guard, inside the menu.
    inside: elements.includes(RequireAuth) && elements.includes(AppShell),
  }
}

describe('page addresses', () => {
  it.each([
    ['/bookings', 'BookingsPage'],
    ['/bookings/bk-1', 'BookingsPage'],
    ['/branches', 'CataloguePage'],
    ['/branches/archived', 'ArchivedRoomsPage'],
    ['/branches/br-1', 'BranchPage'],
    ['/branches/br-1/rooms/new', 'RoomNewPage'],
    ['/branches/br-1/rooms/rm-1/edit', 'RoomEditPage'],
    ['/room-search', 'RoomSearchPage'],
    ['/room-search/providers/prv-1', 'ProviderRoomsPage'],
    ['/discounts', 'DiscountsPage'],
    ['/discounts/pk-1', 'DiscountsPage'],
    ['/ratings', 'RatingsPage'],
    ['/profile', 'ProfilePage'],
    ['/subscription', 'SubscriptionPage'],
    ['/subscription/return', 'CheckoutReturnPage'],
  ])('%s opens %s, only when signed in', async (address, page) => {
    expect(await opens(address)).toEqual({ page, inside: true })
  })

  it.each([
    ['/sign-in', 'SignInPage'],
    ['/register', 'RegisterPage'],
    ['/register/complete', 'CompleteSignUpPage'],
    ['/auth/callback', 'GoogleCallbackPage'],
    ['/no-such-page', 'NotFoundPage'],
  ])('%s opens %s without signing in', async (address, page) => {
    expect(await opens(address)).toEqual({ page, inside: false })
  })
})

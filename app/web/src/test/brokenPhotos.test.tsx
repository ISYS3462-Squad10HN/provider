// A photo or logo that can't be loaded never shows the browser's broken-picture icon.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AccountMenu } from '@/app/AccountMenu'
import { ImageUploader } from '@/headless/ImageUploader'
import { BranchesScreen } from '@/modules/catalogue/ui/BranchesScreen'
import { PhotoStepper } from '@/modules/catalogue/ui/PhotoStepper'
import { ProviderLogo } from '@/modules/catalogue/ui/ProviderLogo'
import { LogoField } from '@/modules/profile/ui/LogoField'
import { useSessionStore } from '@/shared/stores/sessionStore'
import { RoomThumb } from '@/shared/ui'
import { gardenDouble, oneBranch } from './catalogue'
import { renderScreen, signIn, stubServer } from './screen'

const none = () => {}
const one = { id: 'ph-1', url: '/1.jpg', name: '1.jpg', description: '' }
const image = () => document.querySelector('img')

const places: [string, () => ReactElement, string][] = [
  ['Room in a list', () => <RoomThumb url="/1.jpg" />, 'Photo didn’t load'],
  [
    'Room for customers',
    () => <PhotoStepper photos={[one]} roomName="Twin" />,
    'Photo didn’t load',
  ],
  [
    'Room form',
    () => <ImageUploader label="Room photos" initial={[one]} onChange={none} />,
    'Photo didn’t load',
  ],
  ['Provider logo', () => <ProviderLogo name="Sakura Stay" logoUrl="/logo.png" />, 'SS'],
  [
    'Own logo',
    () => <LogoField logoUrl="/logo.png" companyName="Sakura Stay" onChange={none} />,
    'SS',
  ],
  [
    'Account menu',
    () => (
      <AccountMenu company="Sakura Stay" email="a@x.jp" logoUrl="/logo.png" onSignOut={vi.fn()} />
    ),
    'SS',
  ],
]

beforeEach(() => signIn())
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  useSessionStore.getState().signOut()
})

it.each(places)('%s', (_, place, instead) => {
  render(<MemoryRouter>{place()}</MemoryRouter>)
  expect(screen.queryByText(instead)).toBeNull()
  fireEvent.error(image()!)
  expect(image()).toBeNull()
  expect(screen.getByText(instead)).toBeTruthy()
})

it('Branch', async () => {
  stubServer({
    ...oneBranch,
    'GET /catalogue/JP/branches/br-1/rooms': [
      { ...gardenDouble, images: [{ imageId: 'ph-1', url: '/1.jpg', caption: '' }] },
    ],
    'GET /bookings/counts': {},
  })
  renderScreen([{ path: '/branches', element: <BranchesScreen /> }], '/branches')
  await vi.waitFor(() => expect(image()).toBeTruthy())
  fireEvent.error(image()!)
  expect(screen.getByText('Photo didn’t load')).toBeTruthy()
  expect(screen.queryByText('No room photos yet')).toBeNull()
})

it('one bad photo doesn’t stop the next one', () => {
  const two = { ...one, id: 'ph-2', url: '/2.jpg' }
  render(<PhotoStepper photos={[one, two]} roomName="Twin" />)
  fireEvent.error(image()!)
  fireEvent.click(screen.getByRole('button', { name: 'Next photo of Twin' }))
  expect(image()?.getAttribute('src')).toBe('/2.jpg')
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { shrinkLogo } from './shrinkLogo'

// jsdom can't decode or draw pictures: the bitmap's size is given, and the canvas reports what it was asked for.
let drawn: { width: number; height: number; type: string } | null
let encoded: Blob | null

function picture(width: number, height: number, name: string, type: string, bytes = 10) {
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => ({ width, height, close: () => {} })),
  )
  return new File([new Uint8Array(bytes)], name, { type })
}

beforeEach(() => {
  drawn = null
  encoded = new Blob(['small'])
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage: () => {},
  } as unknown as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
    this: HTMLCanvasElement,
    done,
    type,
  ) {
    drawn = { width: this.width, height: this.height, type: type! }
    done(encoded)
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('shrinkLogo (PP-PROFILE-M01)', () => {
  it('fits a large logo in 256 × 256 and keeps its shape', async () => {
    const result = await shrinkLogo(picture(1000, 500, 'my.logo.png', 'image/png'))
    expect(drawn).toEqual({ width: 256, height: 128, type: 'image/png' })
    expect([result.name, result.type]).toEqual(['my.logo.png', 'image/png'])
  })

  it('keeps a photo a JPG, under a matching name', async () => {
    const result = await shrinkLogo(picture(300, 600, 'front.jpeg', 'image/jpeg'))
    expect(drawn).toEqual({ width: 128, height: 256, type: 'image/jpeg' })
    expect([result.name, result.type]).toEqual(['front.jpg', 'image/jpeg'])
  })

  it('keeps the short side of a very wide logo at the 48 pixels the service asks for', async () => {
    await shrinkLogo(picture(2000, 200, 'wordmark.png', 'image/png'))
    expect(drawn).toMatchObject({ width: 480, height: 48 })
  })

  it('sends a small logo as it is, never enlarged', async () => {
    const file = picture(64, 64, 'icon.png', 'image/png')
    expect(await shrinkLogo(file)).toBe(file)
    expect(drawn).toBeNull()
  })

  it('compresses a small but heavy file without changing its size in pixels', async () => {
    await shrinkLogo(picture(200, 100, 'heavy.png', 'image/png', 200_000))
    expect(drawn).toMatchObject({ width: 200, height: 100 })
  })

  it('sends the original when the browser can’t encode it', async () => {
    encoded = null
    const file = picture(1000, 1000, 'logo.png', 'image/png')
    expect(await shrinkLogo(file)).toBe(file)
  })
})

/** The size every logo is shown at, at most (PP-PROFILE-M01, team-defined). */
export const LOGO_PX = 256

/** The account service refuses a logo with a shorter side than this. */
export const LOGO_MIN_PX = 48

/**
 * Shrinks a picked logo to fit inside 256 × 256 (keeping its shape) and re-encodes it before upload: PNG stays PNG
 * (logos often have see-through parts), anything else becomes JPEG at 85 %. The backend resizes again, so a
 * request that skips the browser is handled too. A logo already small enough is sent as it is. A very wide or tall one
 * stays larger, so its short side keeps the service's minimum.
 */
export async function shrinkLogo(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(
    1,
    Math.max(
      LOGO_PX / Math.max(bitmap.width, bitmap.height),
      LOGO_MIN_PX / Math.min(bitmap.width, bitmap.height),
    ),
  )
  if (scale === 1 && file.size < 200_000) {
    bitmap.close()
    return file
  }
  const width = Math.round(bitmap.width * scale)
  const height = Math.round(bitmap.height * scale)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg'
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.85))
  if (!blob) return file
  const name = file.name.replace(/\.[^.]+$/, type === 'image/png' ? '.png' : '.jpg')
  return new File([blob], name, { type })
}

import { useState, type ImgHTMLAttributes, type ReactNode } from 'react'

interface ImageWithFallbackProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src: string
  alt: string
  /** Shown when the image can't be loaded, instead of the browser's broken-picture icon. */
  fallback: ReactNode
}

/** Every image from a service goes through this. A new address gets its own try. */
export function ImageWithFallback({ src, alt, fallback, ...rest }: ImageWithFallbackProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  if (failedSrc === src) return fallback
  return <img {...rest} src={src} alt={alt} onError={() => setFailedSrc(src)} />
}

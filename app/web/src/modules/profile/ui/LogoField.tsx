import { useId, useRef } from 'react'
import { useImageUploader } from '@/headless/ImageUploader'
import { initials } from '@/shared/format'
import { Button, ImageWithFallback, PencilIcon, RemoveIcon, UploadIcon } from '@/shared/ui'
import { LOGO_MIN_PX, LOGO_PX } from '../hooks/shrinkLogo'
import type { LogoChange } from '../hooks/useProfile'
import styles from './LogoField.module.css'

interface LogoFieldProps {
  /** The saved logo, if any. Read once; remount (key) after a save to start again from the saved one. */
  logoUrl: string | null
  companyName: string
  onChange: (change: LogoChange) => void
}

/**
 * The provider's logo: the ImageUploader's behaviour (type and size checks, preview) with one image, drawn as a
 * square tile with Upload / Change and Remove beside it.
 */
export function LogoField({ logoUrl, companyName, onChange }: LogoFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const hintId = useId()
  const uploader = useImageUploader({
    initial: logoUrl ? [{ id: 'saved', url: logoUrl, name: 'Logo', description: '' }] : [],
    maxFiles: 1,
    accept: ['image/jpeg', 'image/png'],
    onChange: (images) => {
      const image = images[0]
      if (!image) onChange(logoUrl ? { kind: 'remove' } : { kind: 'keep' })
      else if (image.file) onChange({ kind: 'upload', file: image.file })
      else onChange({ kind: 'keep' })
    },
  })
  const current = uploader.images[0]
  // Until there is a logo: the company's initials, as the account circle shows them (round 26 6C).
  const letters = (
    <span className={styles.initials} aria-hidden="true">
      {initials(companyName)}
    </span>
  )

  return (
    <div className={styles.logo}>
      <div className={styles.tile}>
        {current ? (
          <ImageWithFallback
            src={current.previewUrl}
            alt={`${companyName} logo`}
            fallback={letters}
          />
        ) : (
          letters
        )}
      </div>
      <div className={styles.side}>
        <span className={styles.label} id={`${hintId}-label`}>
          Logo (optional)
        </span>
        <p className={styles.hint} id={hintId}>
          JPG or PNG up to 5 MB, at least {LOGO_MIN_PX} pixels on each side. We shrink larger ones
          to about {LOGO_PX} pixels for you.
        </p>
        {uploader.errors.map((error) => (
          <p key={error} className={styles.error} role="alert">
            {error}
          </p>
        ))}
        <div className={styles.actions}>
          {current ? (
            // Changing or removing a picked thing: quiet buttons with icons, like Change on the page (round 26 4B).
            <>
              <Button
                type="button"
                variant="quiet"
                size="small"
                aria-describedby={hintId}
                onClick={() => inputRef.current?.click()}
              >
                <PencilIcon />
                Change logo
              </Button>
              <Button
                type="button"
                variant="quiet"
                size="small"
                onClick={() => uploader.remove(current.id)}
              >
                <RemoveIcon />
                Remove logo
              </Button>
            </>
          ) : (
            // The Upload type: picking a file from the computer (round 26 4B).
            <Button
              type="button"
              variant="secondary"
              size="small"
              aria-describedby={hintId}
              onClick={() => inputRef.current?.click()}
            >
              <UploadIcon />
              Upload logo
            </Button>
          )}
        </div>
        <input
          ref={inputRef}
          type="file"
          accept={uploader.accept.join(',')}
          className="sr-only"
          tabIndex={-1}
          aria-labelledby={`${hintId}-label`}
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) uploader.replace(file)
            e.target.value = ''
          }}
        />
      </div>
    </div>
  )
}

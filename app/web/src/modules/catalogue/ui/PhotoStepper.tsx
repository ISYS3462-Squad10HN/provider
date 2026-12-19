import { useState } from 'react'
import styles from './PhotoStepper.module.css'

interface PhotoStepperProps {
  photos: { url: string; description: string }[]
  roomName: string
}

/** A room's photos one at a time, with previous / next and "2 / 5" (W-13). A grey box when there are none. */
export function PhotoStepper({ photos, roomName }: PhotoStepperProps) {
  const [index, setIndex] = useState(0)
  if (photos.length === 0)
    return <div className={`${styles.photo} ${styles.missing}`}>No photos yet</div>

  const photo = photos[index]
  const step = (by: number) => setIndex((i) => (i + by + photos.length) % photos.length)
  return (
    <div className={styles.stepper}>
      <img
        className={styles.photo}
        src={photo.url}
        alt={photo.description || `${roomName}, photo ${index + 1}`}
      />
      {photos.length > 1 ? (
        <>
          <button
            type="button"
            className={`${styles.arrow} ${styles.previous}`}
            aria-label={`Previous photo of ${roomName}`}
            onClick={() => step(-1)}
          >
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path d="M10 3 5 8l5 5" />
            </svg>
          </button>
          <button
            type="button"
            className={`${styles.arrow} ${styles.next}`}
            aria-label={`Next photo of ${roomName}`}
            onClick={() => step(1)}
          >
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path d="m6 3 5 5-5 5" />
            </svg>
          </button>
          <span className={styles.counter} aria-live="polite">
            {index + 1} / {photos.length}
          </span>
        </>
      ) : null}
    </div>
  )
}

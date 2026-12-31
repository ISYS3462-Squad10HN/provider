import { useState } from 'react'
import { ImageWithFallback } from '@/shared/ui'
import styles from './PhotoStepper.module.css'

interface PhotoStepperProps {
  photos: { url: string; description: string }[]
  roomName: string
}

/** A room's photos one at a time, with previous / next and "2 / 5" (W-13). A grey box when there are none. */
export function PhotoStepper({ photos, roomName }: PhotoStepperProps) {
  const [index, setIndex] = useState(0)
  if (photos.length === 0) return <EmptyPhoto>No photo yet</EmptyPhoto>

  const photo = photos[index]
  const step = (by: number) => setIndex((i) => (i + by + photos.length) % photos.length)
  return (
    <div className={styles.stepper}>
      <ImageWithFallback
        className={styles.photo}
        src={photo.url}
        alt={photo.description || `${roomName}, photo ${index + 1}`}
        fallback={<EmptyPhoto>Photo didn’t load</EmptyPhoto>}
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

/** Same look as a room without a photo in Branches and rooms (RoomThumb): grey box, bed outline. */
function EmptyPhoto({ children }: { children: string }) {
  return (
    <div className={`${styles.photo} ${styles.missing}`}>
      <svg viewBox="0 0 24 24" width="32" height="32" aria-hidden="true">
        <path d="M3 18v-6.5A2.5 2.5 0 0 1 5.5 9h13a2.5 2.5 0 0 1 2.5 2.5V18M3 15h18M5 9V6.5A1.5 1.5 0 0 1 6.5 5h11A1.5 1.5 0 0 1 19 6.5V9M3 18v2M21 18v2" />
      </svg>
      <span>{children}</span>
    </div>
  )
}

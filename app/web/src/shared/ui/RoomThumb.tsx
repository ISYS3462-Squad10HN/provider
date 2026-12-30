import { ImageWithFallback } from './ImageWithFallback'
import styles from './RoomThumb.module.css'

/**
 * A room's cover photo at list size (56×40). With no photo: a grey box with an outline and a bed icon, so it
 * still reads as "no photo yet" on a white page (DESIGN.md §6.2). The same box when the photo can't be loaded.
 */
export function RoomThumb({ url }: { url?: string | null }) {
  if (!url) return <EmptyThumb words="No photo yet" />
  return (
    <ImageWithFallback
      className={styles.thumb}
      src={url}
      alt=""
      width={56}
      height={40}
      loading="lazy"
      fallback={<EmptyThumb words="Photo didn’t load" />}
    />
  )
}

function EmptyThumb({ words }: { words: string }) {
  return (
    <span className={`${styles.thumb} ${styles.missing}`} title={words}>
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <path d="M3 18v-6.5A2.5 2.5 0 0 1 5.5 9h13a2.5 2.5 0 0 1 2.5 2.5V18M3 15h18M5 9V6.5A1.5 1.5 0 0 1 6.5 5h11A1.5 1.5 0 0 1 19 6.5V9M3 18v2M21 18v2" />
      </svg>
      <span className="sr-only">{words}</span>
    </span>
  )
}

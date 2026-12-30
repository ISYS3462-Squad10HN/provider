import { useId, useState } from 'react'
import { Alert, ImageWithFallback, UploadIcon } from '@/shared/ui'
import styles from './ImageUploader.module.css'
import { useImageUploader, type UseImageUploaderArgs } from './useImageUploader'

interface ImageUploaderProps extends UseImageUploaderArgs {
  label: string
}

const TYPE_NAMES: Record<string, string> = {
  'image/jpeg': 'JPG',
  'image/png': 'PNG',
  'image/webp': 'WebP',
}

// Default look on top of useImageUploader: a drop area, then the photos in order; the first is the cover.
export function ImageUploader({ label, ...args }: ImageUploaderProps) {
  const uploader = useImageUploader(args)
  const inputId = useId()
  const [dragging, setDragging] = useState(false)
  const [draggedId, setDraggedId] = useState<string | null>(null)
  const [overIndex, setOverIndex] = useState<number | null>(null)
  const types = uploader.accept
    .map((t) => TYPE_NAMES[t] ?? t.split('/')[1].toUpperCase())
    .join(', ')

  return (
    <div className={styles.uploader}>
      <label
        htmlFor={inputId}
        className={[styles.drop, dragging && styles.dragging, !uploader.canAddMore && styles.full]
          .filter(Boolean)
          .join(' ')}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          uploader.add(e.dataTransfer.files)
        }}
      >
        <span className="sr-only">{label}: </span>
        {/* The Upload type's arrow: picking files from the computer (round 26 4B). */}
        <UploadIcon />
        <span>
          Drop photos here or <span className={styles.choose}>choose files</span>
        </span>
        <span className={styles.rules}>
          {types}, up to {uploader.maxSizeMb} MB each, at most {uploader.maxFiles} photos
        </span>
      </label>
      <input
        id={inputId}
        className="sr-only"
        type="file"
        multiple
        accept={uploader.accept.join(',')}
        disabled={!uploader.canAddMore}
        onChange={(e) => {
          if (e.target.files) uploader.add(e.target.files)
          e.target.value = ''
        }}
      />

      {uploader.errors.length > 0 ? (
        <Alert tone="error">
          {uploader.errors.map((msg) => (
            <div key={msg}>{msg}</div>
          ))}
        </Alert>
      ) : null}

      {uploader.images.length > 0 ? (
        <>
          <p className={styles.rules}>
            The first photo is the cover. Drag photos to change the order.
          </p>
          <ol className={styles.grid} aria-label={`${label}, in order`}>
            {uploader.images.map((image, index) => (
              <li
                key={image.id}
                className={[
                  styles.item,
                  draggedId === image.id && styles.dragged,
                  overIndex === index && draggedId !== image.id && styles.over,
                ]
                  .filter(Boolean)
                  .join(' ')}
                draggable
                onDragStart={(e) => {
                  setDraggedId(image.id)
                  e.dataTransfer.effectAllowed = 'move'
                }}
                onDragOver={(e) => {
                  if (!draggedId) return
                  e.preventDefault()
                  setOverIndex(index)
                }}
                onDrop={(e) => {
                  if (!draggedId) return
                  e.preventDefault()
                  e.stopPropagation()
                  uploader.moveTo(draggedId, index)
                  setDraggedId(null)
                  setOverIndex(null)
                }}
                onDragEnd={() => {
                  setDraggedId(null)
                  setOverIndex(null)
                }}
              >
                <div className={styles.frame}>
                  <ImageWithFallback
                    src={image.previewUrl}
                    alt={image.description || `Photo ${index + 1}`}
                    fallback={<span className={styles.failed}>Photo didn’t load</span>}
                  />
                  <span className={styles.badge}>{index === 0 ? 'Cover' : index + 1}</span>
                  <div className={styles.tools}>
                    <button
                      type="button"
                      aria-label={`Move photo ${index + 1} earlier`}
                      disabled={index === 0}
                      onClick={() => uploader.move(image.id, -1)}
                    >
                      ←
                    </button>
                    <button
                      type="button"
                      aria-label={`Move photo ${index + 1} later`}
                      disabled={index === uploader.images.length - 1}
                      onClick={() => uploader.move(image.id, 1)}
                    >
                      →
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove photo ${index + 1}`}
                      onClick={() => uploader.remove(image.id)}
                    >
                      ✕
                    </button>
                  </div>
                </div>
                <label className="sr-only" htmlFor={`${inputId}-d-${image.id}`}>
                  Description of photo {index + 1}
                </label>
                <input
                  id={`${inputId}-d-${image.id}`}
                  className={styles.description}
                  placeholder="Describe this photo"
                  maxLength={140}
                  value={image.description}
                  onChange={(e) => uploader.describe(image.id, e.target.value)}
                />
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </div>
  )
}

import { useId, useState } from 'react'
import { Alert } from '@/shared/ui'
import { useImageUploader, type UseImageUploaderArgs } from './useImageUploader'

interface ImageUploaderProps extends UseImageUploaderArgs {
  label: string
}

export function ImageUploader({ label, ...args }: ImageUploaderProps) {
  const uploader = useImageUploader(args)
  const inputId = useId()
  const [dragging, setDragging] = useState(false)

  return (
    <div className="uploader">
      <label
        htmlFor={inputId}
        className={`uploader__drop${dragging ? ' is-dragging' : ''}`}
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
        <strong>{label}</strong>
        <span className="muted">Drop images here or click to choose</span>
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

      <ol className="uploader__grid">
        {uploader.images.map((image, index) => (
          <li key={image.id} className="uploader__item">
            <img src={image.previewUrl} alt={`Image ${index + 1}: ${image.file.name}`} />
            <div className="uploader__tools">
              <button
                type="button"
                aria-label="Move earlier"
                disabled={index === 0}
                onClick={() => uploader.move(image.id, -1)}
              >
                ←
              </button>
              <button
                type="button"
                aria-label="Move later"
                disabled={index === uploader.images.length - 1}
                onClick={() => uploader.move(image.id, 1)}
              >
                →
              </button>
              <button
                type="button"
                aria-label={`Remove ${image.file.name}`}
                onClick={() => uploader.remove(image.id)}
              >
                ✕
              </button>
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}

import { useCallback, useEffect, useRef, useState } from 'react'

export interface PickedImage {
  id: string
  name: string
  previewUrl: string
  /** Short text for screen readers (alt text). */
  description: string
  /** Set for a newly picked file; empty for a photo that is already saved. */
  file?: File
}

export interface SavedImage {
  id: string
  url: string
  name: string
  description: string
}

export interface UseImageUploaderArgs {
  /** Photos already saved, in order. Read once when the uploader appears. */
  initial?: SavedImage[]
  maxFiles?: number
  maxSizeMb?: number
  accept?: string[]
  onChange?: (images: PickedImage[]) => void
}

const DEFAULT_TYPES = ['image/jpeg', 'image/png', 'image/webp']

// Behaviour only: pick, check type and size, preview, reorder, remove. Uploading is the module's job.
export function useImageUploader({
  initial = [],
  maxFiles = 10,
  maxSizeMb = 5,
  accept = DEFAULT_TYPES,
  onChange,
}: UseImageUploaderArgs = {}) {
  const [images, setImages] = useState<PickedImage[]>(() =>
    initial.map((image) => ({
      id: image.id,
      name: image.name,
      previewUrl: image.url,
      description: image.description,
    })),
  )
  const [errors, setErrors] = useState<string[]>([])
  const urls = useRef(new Set<string>())

  useEffect(() => {
    const current = urls.current
    return () => current.forEach((u) => URL.revokeObjectURL(u))
  }, [])

  const update = useCallback(
    (next: PickedImage[]) => {
      setImages(next)
      onChange?.(next)
    },
    [onChange],
  )

  const add = (files: FileList | File[]) => {
    const problems: string[] = []
    const added: PickedImage[] = []
    for (const file of Array.from(files)) {
      if (!accept.includes(file.type)) {
        problems.push(
          `${file.name}: only ${accept.map((t) => t.split('/')[1].toUpperCase()).join(', ')} files.`,
        )
      } else if (file.size > maxSizeMb * 1024 * 1024) {
        problems.push(`${file.name}: larger than ${maxSizeMb} MB.`)
      } else if (images.length + added.length >= maxFiles) {
        problems.push(`${file.name}: at most ${maxFiles} photos.`)
      } else {
        const previewUrl = URL.createObjectURL(file)
        urls.current.add(previewUrl)
        added.push({ id: crypto.randomUUID(), name: file.name, previewUrl, description: '', file })
      }
    }
    setErrors(problems)
    if (added.length) update([...images, ...added])
  }

  const remove = (id: string) => {
    const target = images.find((i) => i.id === id)
    if (target?.file) {
      URL.revokeObjectURL(target.previewUrl)
      urls.current.delete(target.previewUrl)
    }
    update(images.filter((i) => i.id !== id))
  }

  const move = (id: string, step: -1 | 1) => {
    const from = images.findIndex((i) => i.id === id)
    const to = from + step
    if (from < 0 || to < 0 || to >= images.length) return
    const next = [...images]
    ;[next[from], next[to]] = [next[to], next[from]]
    update(next)
  }

  /** Drag and drop: put the photo at another position. */
  const moveTo = (id: string, to: number) => {
    const from = images.findIndex((i) => i.id === id)
    if (from < 0 || to < 0 || to >= images.length || from === to) return
    const next = [...images]
    const [item] = next.splice(from, 1)
    next.splice(to, 0, item)
    update(next)
  }

  const describe = (id: string, description: string) =>
    update(images.map((i) => (i.id === id ? { ...i, description } : i)))

  return {
    images,
    moveTo,
    describe,
    errors,
    add,
    remove,
    move,
    canAddMore: images.length < maxFiles,
    accept,
    maxSizeMb,
    maxFiles,
  }
}

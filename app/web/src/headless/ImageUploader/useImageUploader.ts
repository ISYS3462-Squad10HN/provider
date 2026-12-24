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

  /** Why a file can't be used, or null when it can. */
  const problemWith = (file: File) => {
    if (!accept.includes(file.type))
      return `${file.name}: only ${accept.map((t) => t.split('/')[1].toUpperCase()).join(', ')} files.`
    if (file.size > maxSizeMb * 1024 * 1024) return `${file.name}: larger than ${maxSizeMb} MB.`
    return null
  }

  const picked = (file: File): PickedImage => {
    const previewUrl = URL.createObjectURL(file)
    urls.current.add(previewUrl)
    return { id: crypto.randomUUID(), name: file.name, previewUrl, description: '', file }
  }

  const forget = (list: PickedImage[]) =>
    list.forEach((image) => {
      if (!image.file) return
      URL.revokeObjectURL(image.previewUrl)
      urls.current.delete(image.previewUrl)
    })

  const add = (files: FileList | File[]) => {
    const problems: string[] = []
    const added: PickedImage[] = []
    for (const file of Array.from(files)) {
      const problem = problemWith(file)
      if (problem) problems.push(problem)
      else if (images.length + added.length >= maxFiles)
        problems.push(`${file.name}: at most ${maxFiles} photos.`)
      else added.push(picked(file))
    }
    setErrors(problems)
    if (added.length) update([...images, ...added])
  }

  /** One-image use (a logo): the new file takes the place of whatever was there. */
  const replace = (file: File) => {
    const problem = problemWith(file)
    setErrors(problem ? [problem] : [])
    if (problem) return
    forget(images)
    update([picked(file)])
  }

  const remove = (id: string) => {
    forget(images.filter((i) => i.id === id))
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
    replace,
    remove,
    move,
    canAddMore: images.length < maxFiles,
    accept,
    maxSizeMb,
    maxFiles,
  }
}

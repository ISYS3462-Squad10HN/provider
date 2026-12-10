import { useCallback, useEffect, useRef, useState } from 'react'

export interface PickedImage {
  id: string
  file: File
  previewUrl: string
}

export interface UseImageUploaderArgs {
  maxFiles?: number
  maxSizeMb?: number
  accept?: string[]
  onChange?: (files: File[]) => void
}

const DEFAULT_TYPES = ['image/jpeg', 'image/png', 'image/webp']

// Behaviour only: pick, check type and size, preview, reorder, remove. Uploading is the module's job.
export function useImageUploader({
  maxFiles = 10,
  maxSizeMb = 5,
  accept = DEFAULT_TYPES,
  onChange,
}: UseImageUploaderArgs = {}) {
  const [images, setImages] = useState<PickedImage[]>([])
  const [errors, setErrors] = useState<string[]>([])
  const urls = useRef(new Set<string>())

  useEffect(() => {
    const current = urls.current
    return () => current.forEach((u) => URL.revokeObjectURL(u))
  }, [])

  const update = useCallback(
    (next: PickedImage[]) => {
      setImages(next)
      onChange?.(next.map((i) => i.file))
    },
    [onChange],
  )

  const add = (files: FileList | File[]) => {
    const problems: string[] = []
    const added: PickedImage[] = []
    for (const file of Array.from(files)) {
      if (!accept.includes(file.type)) {
        problems.push(`${file.name}: only ${accept.map((t) => t.split('/')[1]).join(', ')} files.`)
      } else if (file.size > maxSizeMb * 1024 * 1024) {
        problems.push(`${file.name}: larger than ${maxSizeMb} MB.`)
      } else if (images.length + added.length >= maxFiles) {
        problems.push(`${file.name}: at most ${maxFiles} images.`)
      } else {
        const previewUrl = URL.createObjectURL(file)
        urls.current.add(previewUrl)
        added.push({ id: crypto.randomUUID(), file, previewUrl })
      }
    }
    setErrors(problems)
    if (added.length) update([...images, ...added])
  }

  const remove = (id: string) => {
    const target = images.find((i) => i.id === id)
    if (target) {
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

  return { images, errors, add, remove, move, canAddMore: images.length < maxFiles, accept }
}

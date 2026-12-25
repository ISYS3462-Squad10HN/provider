import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useImageUploader, type UseImageUploaderArgs } from './useImageUploader'

const file = (name: string, type = 'image/jpeg', size = 10) => {
  const made = new File(['x'], name, { type })
  Object.defineProperty(made, 'size', { value: size })
  return made
}
const saved = (id: string) => ({ id, url: `/${id}.jpg`, name: id, description: '' })
const MB = 1024 * 1024

const revoke = vi.fn()
beforeEach(() => {
  let n = 0
  URL.createObjectURL = vi.fn(() => `blob:${++n}`)
  URL.revokeObjectURL = revoke
})
afterEach(() => revoke.mockClear())

function setup(args: UseImageUploaderArgs = {}) {
  const onChange = vi.fn()
  const hook = renderHook(() => useImageUploader({ onChange, ...args }))
  return { ...hook, onChange, names: () => hook.result.current.images.map((i) => i.name) }
}

describe('useImageUploader (headless behaviour, no markup)', () => {
  it('takes the good files and names each one it refused', () => {
    const { result, names } = setup()
    act(() =>
      result.current.add([
        file('ok.jpg'),
        file('plan.pdf', 'application/pdf'),
        file('limit.png', 'image/png', 5 * MB),
        file('huge.png', 'image/png', 5 * MB + 1),
      ]),
    )
    expect(names()).toEqual(['ok.jpg', 'limit.png'])
    expect(result.current.errors).toEqual([
      'plan.pdf: only JPEG, PNG, WEBP files.',
      'huge.png: larger than 5 MB.',
    ])
  })

  it('counts saved photos towards the limit', () => {
    const { result, names } = setup({ initial: [saved('a'), saved('b')], maxFiles: 3 })
    act(() => result.current.add([file('c.jpg'), file('d.jpg')]))
    expect(names()).toEqual(['a', 'b', 'c.jpg'])
    expect(result.current.errors).toEqual(['d.jpg: at most 3 photos.'])
    expect(result.current.canAddMore).toBe(false)
  })

  it('reports nothing changed when every file was refused, and clears old errors on the next pick', () => {
    const { result, onChange } = setup()
    act(() => result.current.add([file('plan.pdf', 'application/pdf')]))
    expect(onChange).not.toHaveBeenCalled()
    act(() => result.current.add([file('ok.jpg')]))
    expect(result.current.errors).toEqual([])
  })

  it('moves a photo to be the cover, and stops at both ends', () => {
    const { result, names, onChange } = setup({ initial: [saved('a'), saved('b'), saved('c')] })
    act(() => result.current.move('a', -1))
    act(() => result.current.move('c', 1))
    expect(onChange).not.toHaveBeenCalled()
    act(() => result.current.move('b', -1))
    expect(names()).toEqual(['b', 'a', 'c'])
    act(() => result.current.moveTo('c', 0))
    expect(names()).toEqual(['c', 'b', 'a'])
  })

  it('keeps a photo’s description when the order changes', () => {
    const { result } = setup({ initial: [saved('a'), saved('b')] })
    act(() => result.current.describe('b', 'View of the garden'))
    act(() => result.current.move('b', -1))
    expect(result.current.images[0]).toMatchObject({ id: 'b', description: 'View of the garden' })
  })

  it('frees the preview of a removed new photo, never the address of a saved one', () => {
    const { result } = setup({ initial: [saved('a')] })
    act(() => result.current.add([file('new.jpg')]))
    act(() => result.current.remove(result.current.images[1].id))
    act(() => result.current.remove('a'))
    expect(revoke.mock.calls).toEqual([['blob:1']])
    expect(result.current.images).toEqual([])
  })

  it('frees the previews still shown when the form closes', () => {
    const { result, unmount } = setup()
    act(() => result.current.add([file('a.jpg'), file('b.jpg')]))
    unmount()
    expect(revoke.mock.calls.flat().sort()).toEqual(['blob:1', 'blob:2'])
  })

  it('keeps the current logo when the new file can’t be used', () => {
    const { result, names, onChange } = setup({ initial: [saved('logo')], maxFiles: 1 })
    act(() => result.current.replace(file('logo.gif', 'image/gif')))
    expect(names()).toEqual(['logo'])
    expect(onChange).not.toHaveBeenCalled()
    act(() => result.current.replace(file('new-logo.png', 'image/png')))
    expect(names()).toEqual(['new-logo.png'])
  })
})

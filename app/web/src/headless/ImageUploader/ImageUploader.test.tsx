import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ImageUploader } from './ImageUploader'
import type { PickedImage, UseImageUploaderArgs } from './useImageUploader'

const saved = (id: string) => ({ id, url: `/${id}.jpg`, name: `${id}.jpg`, description: id })
const photo = (name: string, type = 'image/jpeg', size = 10) =>
  new File([new Uint8Array(size)], name, { type })

let photos: PickedImage[] = []
const order = () => photos.map((p) => p.description || p.name)

function open(args: UseImageUploaderArgs = {}) {
  render(<ImageUploader label="Photos" onChange={(next) => (photos = next)} {...args} />)
}
const items = () => screen.getAllByRole('listitem')
const dropArea = () => screen.getByText(/Drop photos here/).closest('label')!
/** jsdom has no drag data of its own. */
const files = (...list: File[]) => ({ dataTransfer: { files: list, effectAllowed: '' } })

beforeEach(() => {
  photos = []
  URL.createObjectURL = vi.fn((file) => `blob:${(file as File).name}`)
  URL.revokeObjectURL = vi.fn()
})
afterEach(cleanup)

describe('photo uploader', () => {
  it('takes photos that are picked or dropped, and calls the first one the cover', () => {
    open()
    const input = screen.getByLabelText<HTMLInputElement>(/Photos: /)
    fireEvent.change(input, { target: { files: [photo('one.jpg')] } })
    fireEvent.drop(dropArea(), files(photo('two.jpg'), photo('three.png', 'image/png')))
    expect(order()).toEqual(['one.jpg', 'two.jpg', 'three.png'])
    expect(within(items()[0]).getByText('Cover')).toBeTruthy()
    expect(within(items()[1]).queryByText('Cover')).toBeNull()
  })

  it('says why a file can’t be used, and still takes the good ones', () => {
    open({ maxSizeMb: 1 })
    fireEvent.drop(
      dropArea(),
      files(
        photo('plan.pdf', 'application/pdf'),
        photo('huge.jpg', 'image/jpeg', 1024 * 1024 + 1),
        photo('fine.jpg'),
      ),
    )
    expect(screen.getByText('plan.pdf: only JPEG, PNG, WEBP files.')).toBeTruthy()
    expect(screen.getByText('huge.jpg: larger than 1 MB.')).toBeTruthy()
    expect(order()).toEqual(['fine.jpg'])
  })

  it('takes no more than the limit, also when photos are dropped', () => {
    open({ initial: [saved('a')], maxFiles: 2 })
    fireEvent.drop(dropArea(), files(photo('b.jpg'), photo('c.jpg')))
    expect(order()).toEqual(['a', 'b.jpg'])
    expect(screen.getByText('c.jpg: at most 2 photos.')).toBeTruthy()
    expect(screen.getByLabelText<HTMLInputElement>(/Photos: /).disabled).toBe(true)
    fireEvent.drop(dropArea(), files(photo('d.jpg')))
    expect(order()).toEqual(['a', 'b.jpg'])
  })

  it('changes the order with the buttons, which stop at both ends', () => {
    open({ initial: [saved('a'), saved('b'), saved('c')] })
    const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })
    expect(button('Move photo 1 earlier').disabled).toBe(true)
    expect(button('Move photo 3 later').disabled).toBe(true)
    fireEvent.click(button('Move photo 3 earlier'))
    expect(order()).toEqual(['a', 'c', 'b'])
    fireEvent.click(button('Move photo 1 later'))
    expect(order()).toEqual(['c', 'a', 'b'])
  })

  it('changes the order by dragging, and adds nothing when a photo is dropped on itself', () => {
    open({ initial: [saved('a'), saved('b'), saved('c')] })
    fireEvent.dragStart(items()[2], files())
    fireEvent.dragOver(items()[0], files())
    fireEvent.drop(items()[0], files())
    expect(order()).toEqual(['c', 'a', 'b'])
    // The move is over: what is dropped on another photo now doesn't take the last one along.
    fireEvent.drop(items()[2], files(photo('other.jpg')))
    expect(order()).toEqual(['c', 'a', 'b'])

    fireEvent.dragStart(items()[1], files())
    fireEvent.drop(items()[1], files())
    expect(order()).toEqual(['c', 'a', 'b'])

    // Let go outside the list: that move is over too.
    fireEvent.dragStart(items()[0], files())
    fireEvent.dragEnd(items()[0])
    fireEvent.drop(items()[2], files(photo('other.jpg')))
    expect(order()).toEqual(['c', 'a', 'b'])
    fireEvent.drop(dropArea(), files(photo('new.jpg')))
    expect(order()).toEqual(['c', 'a', 'b', 'new.jpg'])
  })

  it('removes and describes the photo it says, and frees the memory of a new one', () => {
    open({ initial: [saved('a'), saved('b')] })
    fireEvent.drop(dropArea(), files(photo('new.jpg')))
    fireEvent.change(screen.getByLabelText('Description of photo 2'), {
      target: { value: 'View over the garden' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Remove photo 1' }))
    expect(order()).toEqual(['View over the garden', 'new.jpg'])
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Remove photo 2' }))
    expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:new.jpg')
    expect(order()).toEqual(['View over the garden'])
  })
})

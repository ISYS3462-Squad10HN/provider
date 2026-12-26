import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Combobox } from './Combobox'
import { matchOptions, type ComboOption } from './useCombobox'

const cities: ComboOption[] = ['Higashiosaka', 'Kyoto', 'Osaka', 'Osakasayama', 'Tsu'].map(
  (label) => ({ value: label.toUpperCase(), label }),
)

function open(options = cities, start = '') {
  const chosen: string[] = []
  const submit = vi.fn((event: { preventDefault: () => void }) => event.preventDefault())
  function Form() {
    const [value, setValue] = useState(start)
    return (
      <form onSubmit={submit}>
        <Combobox
          label="City"
          many="cities"
          options={options}
          value={value}
          onChange={(next) => {
            chosen.push(next)
            setValue(next)
          }}
        />
        <button>Save</button>
      </form>
    )
  }
  render(<Form />)
  const input = screen.getByRole('combobox') as HTMLInputElement
  const type = (value: string) => fireEvent.change(input, { target: { value } })
  /** True when the browser would go on with the key (send the form, close the dialog). */
  const key = (name: string) => fireEvent.keyDown(input, { key: name })
  const shown = () => screen.queryAllByRole('option').map((o) => o.textContent)
  return { input, type, key, shown, chosen, submit }
}
afterEach(cleanup)

describe('Combobox', () => {
  it('finds names that start with the text first, then those that contain it, whatever the accents', () => {
    expect(matchOptions(cities, ' OSAKA ').map((o) => o.label)).toEqual([
      'Osaka',
      'Osakasayama',
      'Higashiosaka',
    ])
    expect(matchOptions([{ value: 'o', label: 'Ōsaka' }], 'osaka')).toHaveLength(1)
    const kyo = ['Kyogoku', 'Kyonan', 'Kyotanabe', 'Kyoto'].map((l) => ({ value: l, label: l }))
    expect(matchOptions(kyo, 'kyo')[0].label).toBe('Kyoto')
  })

  it('chooses with the keyboard: Enter takes the highlighted match and doesn’t send the form', () => {
    const { input, type, key, shown, chosen } = open()
    type('osa')
    expect(shown()).toEqual(['Osaka', 'Osakasayama', 'Higashiosaka'])
    key('ArrowDown')
    const active = document.getElementById(input.getAttribute('aria-activedescendant')!)
    expect(active?.textContent).toBe('Osakasayama')
    expect(key('Enter')).toBe(false)
    expect(chosen.at(-1)).toBe('OSAKASAYAMA')
    expect(input.value).toBe('Osakasayama')
    expect(shown()).toEqual([])
    // With the list closed, Enter is the form's again.
    expect(key('Enter')).toBe(true)
  })

  it('chooses with the mouse, without the field losing focus first', () => {
    const { input, type, chosen } = open()
    type('kyo')
    const option = screen.getByRole('option', { name: 'Kyoto' })
    expect(fireEvent.mouseDown(option)).toBe(false)
    fireEvent.click(option)
    expect(chosen).toEqual(['KYOTO'])
    expect(input.value).toBe('Kyoto')
  })

  it('lets go of the chosen one as soon as something else is typed', () => {
    const { input, type, chosen } = open(cities, 'KYOTO')
    expect(input.value).toBe('Kyoto')
    type('Kyot')
    expect(chosen).toEqual([''])
    fireEvent.blur(input)
    expect(input.value).toBe('Kyot')
    expect(chosen).toEqual([''])
  })

  it('counts a name typed in full as chosen when leaving the field', () => {
    const { input, type, chosen } = open()
    type('osaka')
    fireEvent.blur(input)
    expect(chosen).toEqual(['OSAKA'])
    expect(input.value).toBe('Osaka')
  })

  it('doesn’t guess between two with the same name', () => {
    const same = ['a', 'b'].map((value) => ({ value, label: 'Asahi', detail: value }))
    const { input, type, chosen } = open(same)
    type('asahi')
    fireEvent.blur(input)
    expect(chosen).toEqual([])
  })

  it('Escape closes the list, and only then belongs to the dialog around it', () => {
    const { type, key, shown } = open()
    type('osa')
    expect(key('Escape')).toBe(false)
    expect(shown()).toEqual([])
    expect(key('Escape')).toBe(true)
  })

  it('shows part of a long list and says so, and says when nothing matches', () => {
    const many = Array.from({ length: 1742 }, (_, i) => ({ value: `${i}`, label: `Town ${i}` }))
    const { input, type, shown } = open(many)
    fireEvent.click(input)
    expect(shown()).toHaveLength(50)
    expect(screen.getByRole('status').textContent).toMatch(/^First 50 of 1,742 cities\./)
    type('Town 1741')
    expect(shown()).toEqual(['Town 1741'])
    expect(screen.queryByRole('status')).toBeNull()
    type('Paris')
    expect(screen.getByRole('status').textContent).toBe('No cities match')
  })
})

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { Tabs } from './Tabs'

afterEach(cleanup)

function Example() {
  const [value, setValue] = useState('a')
  const items = ['a', 'b', 'c'].map((id) => ({ id, label: id }))
  return <Tabs label="Example" panelId="panel" items={items} value={value} onChange={setValue} />
}

describe('Tabs with the keyboard', () => {
  it('moves with the arrows, around both ends, and with Home and End; focus follows', () => {
    render(<Example />)
    const steps: [key: string, tab: string][] = [
      ['ArrowRight', 'b'],
      ['End', 'c'],
      ['ArrowRight', 'a'],
      ['ArrowLeft', 'c'],
      ['Home', 'a'],
    ]
    for (const [key, expected] of steps) {
      fireEvent.keyDown(screen.getByRole('tab', { selected: true }), { key })
      const selected = screen.getByRole('tab', { selected: true })
      expect(selected.textContent).toBe(expected)
      expect(document.activeElement).toBe(selected)
    }
    // Only the selected tab is in the Tab order.
    expect(screen.getAllByRole('tab').map((t) => t.tabIndex)).toEqual([0, -1, -1])
  })
})

import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useMultiSelect, type Option } from './useMultiSelect'

const options: Option[] = [
  { value: 'FREE_WIFI', label: 'Free Wi-Fi' },
  { value: 'KITCHEN', label: 'Kitchen' },
  { value: 'PETS_ALLOWED', label: 'Pets allowed' },
]

describe('useMultiSelect (headless behaviour, no markup)', () => {
  it('toggles a value on and off through onChange', () => {
    const onChange = vi.fn()
    const { result, rerender } = renderHook(
      ({ value }) => useMultiSelect({ options, value, onChange }),
      { initialProps: { value: ['KITCHEN'] } },
    )
    expect(result.current.isSelected('KITCHEN')).toBe(true)
    act(() => result.current.toggle('FREE_WIFI'))
    expect(onChange).toHaveBeenLastCalledWith(['KITCHEN', 'FREE_WIFI'])
    rerender({ value: ['KITCHEN', 'FREE_WIFI'] })
    act(() => result.current.toggle('KITCHEN'))
    expect(onChange).toHaveBeenLastCalledWith(['FREE_WIFI'])
  })

  it('filters by label, ignoring case', () => {
    const { result } = renderHook(() => useMultiSelect({ options, value: [], onChange: vi.fn() }))
    act(() => result.current.setFilter('  KIT '))
    expect(result.current.visible.map((o) => o.value)).toEqual(['KITCHEN'])
  })

  it('selects all and clears', () => {
    const onChange = vi.fn()
    const { result } = renderHook(() => useMultiSelect({ options, value: [], onChange }))
    act(() => result.current.selectAll())
    expect(onChange).toHaveBeenLastCalledWith(['FREE_WIFI', 'KITCHEN', 'PETS_ALLOWED'])
    act(() => result.current.clear())
    expect(onChange).toHaveBeenLastCalledWith([])
  })
})

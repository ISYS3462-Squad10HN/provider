import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useConfirmDialog } from './useConfirmDialog'

describe('useConfirmDialog (headless behaviour, no markup)', () => {
  it('opens, runs the action on confirm and closes', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined)
    const { result } = renderHook(() => useConfirmDialog())
    act(() => result.current.open({ title: 'Archive Bunk room?', message: '…', onConfirm }))
    expect(result.current.isOpen).toBe(true)
    await act(() => result.current.confirm())
    expect(onConfirm).toHaveBeenCalledOnce()
    expect(result.current.isOpen).toBe(false)
  })

  it('stays open with the error when the action fails', async () => {
    const { result } = renderHook(() => useConfirmDialog())
    act(() =>
      result.current.open({
        title: 'Archive Deluxe twin?',
        message: '…',
        onConfirm: () => Promise.reject(new Error('This room has pending bookings now.')),
      }),
    )
    await act(() => result.current.confirm())
    expect(result.current.isOpen).toBe(true)
    expect(result.current.error).toBe('This room has pending bookings now.')
    expect(result.current.pending).toBe(false)
  })

  it('calls onCancel when dismissed', () => {
    const onCancel = vi.fn()
    const { result } = renderHook(() => useConfirmDialog())
    act(() => result.current.open({ title: 't', message: 'm', onConfirm: vi.fn(), onCancel }))
    act(() => result.current.cancel())
    expect(onCancel).toHaveBeenCalledOnce()
    expect(result.current.isOpen).toBe(false)
  })
})

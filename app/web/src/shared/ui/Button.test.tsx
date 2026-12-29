import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Button } from './Button'

afterEach(cleanup)

const button = () => screen.getByRole<HTMLButtonElement>('button')

describe('a busy button', () => {
  it('stays focusable, so a keyboard user can press it again after the answer', () => {
    const { rerender } = render(<Button>Save</Button>)
    button().focus()
    rerender(<Button busy>Save</Button>)
    // A browser takes the focus away from a disabled button; jsdom doesn't, so this checks the attribute.
    expect(button().disabled).toBe(false)
    expect(button().getAttribute('aria-disabled')).toBe('true')
    expect(button().getAttribute('aria-busy')).toBe('true')
    rerender(<Button>Save</Button>)
    expect(document.activeElement).toBe(button())
    expect(button().hasAttribute('aria-disabled')).toBe(false)
  })

  it('stays focusable when there is nothing left to save before the answer is in', () => {
    render(
      <Button busy disabled>
        Save
      </Button>,
    )
    expect(button().disabled).toBe(false)
  })

  it('ignores presses, also for what is around it', () => {
    const [press, around] = [vi.fn(), vi.fn()]
    const show = (busy: boolean) => (
      <div onClick={around}>
        <Button busy={busy} onClick={press}>
          Refresh
        </Button>
      </div>
    )
    const { rerender } = render(show(true))
    fireEvent.click(button())
    expect(press).not.toHaveBeenCalled()
    expect(around).not.toHaveBeenCalled()
    rerender(show(false))
    fireEvent.click(button())
    expect(press).toHaveBeenCalledOnce()
  })

  it('does not send its form a second time', () => {
    const submit = vi.fn((event: { preventDefault: () => void }) => event.preventDefault())
    const show = (busy: boolean) => (
      <form onSubmit={submit}>
        <Button type="submit" busy={busy}>
          Save
        </Button>
      </form>
    )
    const { rerender } = render(show(true))
    // Enter in a field also arrives as a click on the form's submit button.
    fireEvent.click(button())
    expect(submit).not.toHaveBeenCalled()
    rerender(show(false))
    fireEvent.click(button())
    expect(submit).toHaveBeenCalledOnce()
  })
})

it('a disabled button is really disabled', () => {
  render(<Button disabled>Save</Button>)
  expect(button().disabled).toBe(true)
})

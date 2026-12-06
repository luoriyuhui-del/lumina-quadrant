import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HoldConfirmButton } from './HoldConfirmButton'

describe('HoldConfirmButton', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('switches to holding label, cancels if released early, and fires at 1200ms', async () => {
    vi.useFakeTimers()
    const onConfirm = vi.fn()

    render(
      <HoldConfirmButton
        label="按住删除"
        holdingLabel="继续按住"
        durationMs={1200}
        onConfirm={onConfirm}
      />,
    )

    const button = screen.getByRole('button', { name: /按住删除/ })
    expect(button).toHaveTextContent('按住删除')

    // 按下 800ms 后提前松手，不应触发
    fireEvent.pointerDown(button, { button: 0, pointerType: 'mouse' })
    expect(button).toHaveTextContent('继续按住')
    expect(button).toHaveClass('is-holding')

    await act(async () => {
      vi.advanceTimersByTime(800)
    })
    fireEvent.pointerUp(button)
    expect(button).toHaveTextContent('按住删除')
    expect(button).not.toHaveClass('is-holding')
    expect(onConfirm).not.toHaveBeenCalled()

    // 完整按住 1200ms 立即执行
    fireEvent.pointerDown(button, { button: 0, pointerType: 'mouse' })
    await act(async () => {
      vi.advanceTimersByTime(1200)
    })
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })

  it('supports keyboard hold via Enter without repeating', async () => {
    vi.useFakeTimers()
    const onConfirm = vi.fn()

    render(
      <HoldConfirmButton
        label="按住重置"
        holdingLabel="继续按住"
        durationMs={1200}
        onConfirm={onConfirm}
      />,
    )

    const button = screen.getByRole('button', { name: /按住重置/ })
    fireEvent.keyDown(button, { key: 'Enter', repeat: false })
    fireEvent.keyDown(button, { key: 'Enter', repeat: true })

    await act(async () => {
      vi.advanceTimersByTime(1200)
    })

    expect(onConfirm).toHaveBeenCalledTimes(1)
  })
})

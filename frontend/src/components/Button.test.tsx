import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Button } from './Button'

describe('Button click throttle', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('throttles rapid double clicks within throttleMs and allows click after cooldown', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-03T12:00:00Z'))
    const onClick = vi.fn()

    render(
      <Button throttleMs={400} onClick={onClick}>
        保存
      </Button>,
    )

    const btn = screen.getByRole('button', { name: '保存' })
    fireEvent.click(btn)
    fireEvent.click(btn)
    vi.advanceTimersByTime(250)
    fireEvent.click(btn)
    expect(onClick).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(150)
    fireEvent.click(btn)
    expect(onClick).toHaveBeenCalledTimes(2)
  })

  it('allows immediate repeated clicks when throttleMs is 0', () => {
    const onClick = vi.fn()
    render(
      <Button throttleMs={0} onClick={onClick}>
        无节流
      </Button>,
    )
    const btn = screen.getByRole('button', { name: '无节流' })
    fireEvent.click(btn)
    fireEvent.click(btn)
    expect(onClick).toHaveBeenCalledTimes(2)
  })
})

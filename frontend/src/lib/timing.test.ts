import { afterEach, describe, expect, it, vi } from 'vitest'
import { debounce, throttle } from '@/lib/timing'

describe('timing utilities (debounce & throttle)', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('debounce collapses burst calls and invokes once after delay', () => {
    vi.useFakeTimers()
    const spy = vi.fn()
    const fn = debounce(spy, 1000)

    fn('a')
    vi.advanceTimersByTime(600)
    fn('ab')
    vi.advanceTimersByTime(600)
    fn('abc')
    expect(spy).not.toHaveBeenCalled()

    vi.advanceTimersByTime(999)
    expect(spy).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1)
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy).toHaveBeenCalledWith('abc')
  })

  it('debounce supports cancel and flush cleanly', () => {
    vi.useFakeTimers()
    const spy = vi.fn()
    const fn = debounce(spy, 1000)

    fn('draft-1')
    fn.cancel()
    vi.advanceTimersByTime(2000)
    expect(spy).not.toHaveBeenCalled()

    fn('draft-2')
    fn.flush()
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy).toHaveBeenCalledWith('draft-2')

    vi.advanceTimersByTime(2000)
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('throttle executes leading call immediately and drops clicks within cooldown', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-03T12:00:00Z'))
    const spy = vi.fn()
    const fn = throttle(spy, 500)

    fn('first')
    fn('second-burst')
    vi.advanceTimersByTime(300)
    fn('third-burst')
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy).toHaveBeenCalledWith('first')

    vi.advanceTimersByTime(200)
    fn('after-cooldown')
    expect(spy).toHaveBeenCalledTimes(2)
    expect(spy).toHaveBeenLastCalledWith('after-cooldown')
  })
})

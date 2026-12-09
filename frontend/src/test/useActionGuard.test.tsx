import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useActionGuard, useKeyedActionGuard } from '@/hooks/useActionGuard'

describe('useActionGuard', () => {
  it('blocks rapid double invocations synchronously while in-flight and during throttle window', async () => {
    vi.useFakeTimers()
    try {
      const { result } = renderHook(() => useActionGuard(350))
      let resolveFirst: (() => void) | undefined
      const spy = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            resolveFirst = resolve
          }),
      )

      act(() => {
        void result.current.run(spy)
        void result.current.run(spy)
      })
      expect(spy).toHaveBeenCalledTimes(1)
      expect(result.current.busy).toBe(true)

      await act(async () => {
        resolveFirst?.()
        await Promise.resolve()
      })
      expect(result.current.busy).toBe(false)

      // Still inside 350ms throttle window -> blocked
      act(() => {
        void result.current.run(spy)
      })
      expect(spy).toHaveBeenCalledTimes(1)

      // Advance past throttle window -> allowed again
      vi.advanceTimersByTime(360)
      await act(async () => {
        const p = result.current.run(spy)
        resolveFirst?.()
        await p
      })
      expect(spy).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('isolates in-flight locks per key in useKeyedActionGuard', async () => {
    const { result } = renderHook(() => useKeyedActionGuard<number>(0))
    const resolvers = new Map<number, () => void>()
    const spy = vi.fn(
      (id: number) =>
        new Promise<void>((resolve) => {
          resolvers.set(id, resolve)
        }),
    )

    act(() => {
      void result.current.runKeyed(1, () => spy(1))
      void result.current.runKeyed(1, () => spy(1))
      void result.current.runKeyed(2, () => spy(2))
    })

    expect(spy).toHaveBeenCalledTimes(2)
    expect(result.current.isBusy(1)).toBe(true)
    expect(result.current.isBusy(2)).toBe(true)

    await act(async () => {
      resolvers.get(1)?.()
      await Promise.resolve()
    })
    expect(result.current.isBusy(1)).toBe(false)
    expect(result.current.isBusy(2)).toBe(true)
  })
})

import { describe, expect, it, vi } from 'vitest'
import { installChunkPreloadRecovery } from '@/services/preloadRecovery'

describe('installChunkPreloadRecovery', () => {
  it('reloads once on vite:preloadError and prevents reload loops within cooldown', () => {
    const store = new Map<string, string>()
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value)
      },
    }
    let currentTime = 100_000
    const reload = vi.fn()

    const cleanup = installChunkPreloadRecovery({
      reload,
      now: () => currentTime,
      storage,
    })

    const firstEvent = new Event('vite:preloadError', { cancelable: true })
    window.dispatchEvent(firstEvent)
    expect(firstEvent.defaultPrevented).toBe(true)
    expect(reload).toHaveBeenCalledTimes(1)

    currentTime += 5_000
    const secondEvent = new Event('vite:preloadError', { cancelable: true })
    window.dispatchEvent(secondEvent)
    expect(secondEvent.defaultPrevented).toBe(false)
    expect(reload).toHaveBeenCalledTimes(1)

    currentTime += 31_000
    const thirdEvent = new Event('vite:preloadError', { cancelable: true })
    window.dispatchEvent(thirdEvent)
    expect(thirdEvent.defaultPrevented).toBe(true)
    expect(reload).toHaveBeenCalledTimes(2)

    cleanup()
  })
})

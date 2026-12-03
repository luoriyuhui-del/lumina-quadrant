export interface DebouncedFunction<T extends (...args: never[]) => void> {
  (...args: Parameters<T>): void
  cancel: () => void
  flush: () => void
}

export interface ThrottledFunction<T extends (...args: never[]) => void> {
  (...args: Parameters<T>): void
  cancel: () => void
}

/**
 * 标准防抖：连续触发时不断重置倒计时，仅在停止触发 delay 毫秒后执行最后一次。
 * 支持 cancel() 取消待执行任务，以及 flush() 立即触发一次待执行任务。
 */
export function debounce<T extends (...args: never[]) => void>(
  fn: T,
  delay = 300,
): DebouncedFunction<T> {
  let timer: ReturnType<typeof setTimeout> | null = null
  let pendingArgs: Parameters<T> | null = null

  const debounced = ((...args: Parameters<T>) => {
    pendingArgs = args
    if (timer !== null) {
      clearTimeout(timer)
    }
    timer = setTimeout(() => {
      timer = null
      const latest = pendingArgs
      pendingArgs = null
      if (latest) {
        fn(...latest)
      }
    }, delay)
  }) as DebouncedFunction<T>

  debounced.cancel = () => {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
    pendingArgs = null
  }

  debounced.flush = () => {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
      const latest = pendingArgs
      pendingArgs = null
      if (latest) {
        fn(...latest)
      }
    }
  }

  return debounced
}

/**
 * 标准前缘节流阀（Leading Throttle）：首次触发立刻执行，并在 interval 毫秒冷却期内忽略重复触发。
 */
export function throttle<T extends (...args: never[]) => void>(
  fn: T,
  interval = 350,
): ThrottledFunction<T> {
  let lastInvokeTime = -Infinity

  const throttled = ((...args: Parameters<T>) => {
    const now = Date.now()
    if (now - lastInvokeTime >= interval) {
      lastInvokeTime = now
      fn(...args)
    }
  }) as ThrottledFunction<T>

  throttled.cancel = () => {
    lastInvokeTime = -Infinity
  }

  return throttled
}

export function formatClockTime(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

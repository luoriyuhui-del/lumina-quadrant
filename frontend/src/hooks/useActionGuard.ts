import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * 同步级并发防重入 + 节流点击守卫（适用于非 <Button> 的原生可点元素：chip、卡片按钮、Toast 动作等）。
 *
 * 与 Button.tsx 保持同一拦截口径：
 * - 0ms 同步 inFlightRef 并发锁：即使在同一渲染帧内极速连点，也不会在 React setState 提交前打穿；
 * - throttleMs 冷却节流（默认 350ms）：阻止短时间连续误触；
 * - 自动暴露 busy 状态，供 UI 渲染禁用/加载态。
 */
export function useActionGuard(throttleMs = 350) {
  const inFlightRef = useRef(false)
  const lastRunAtRef = useRef(-Infinity)
  const mountedRef = useRef(true)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const run = useCallback(
    <T,>(task: () => T | Promise<T>): Promise<T | undefined> => {
      if (inFlightRef.current) return Promise.resolve(undefined)
      if (throttleMs > 0) {
        const now = Date.now()
        if (now - lastRunAtRef.current < throttleMs) {
          return Promise.resolve(undefined)
        }
        lastRunAtRef.current = now
      }

      inFlightRef.current = true
      setBusy(true)
      try {
        const result = task()
        if (
          result &&
          typeof (result as PromiseLike<T>).then === 'function'
        ) {
          return Promise.resolve(result).finally(() => {
            inFlightRef.current = false
            if (mountedRef.current) {
              setBusy(false)
            }
          })
        }
        inFlightRef.current = false
        setBusy(false)
        return Promise.resolve(result)
      } catch (error) {
        inFlightRef.current = false
        if (mountedRef.current) {
          setBusy(false)
        }
        return Promise.reject(error)
      }
    },
    [throttleMs],
  )

  return { busy, run }
}

/**
 * 按 key 维度隔离的同步级并发锁 + 节流守卫（适用于列表中的 chip/卡片操作按钮）。
 */
export function useKeyedActionGuard<K extends string | number>(
  throttleMs = 350,
) {
  const inFlightKeysRef = useRef<Set<K>>(new Set())
  const lastRunAtMapRef = useRef<Map<K, number>>(new Map())
  const mountedRef = useRef(true)
  const [busyKeys, setBusyKeys] = useState<Set<K>>(() => new Set())

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const runKeyed = useCallback(
    <T,>(key: K, task: () => T | Promise<T>): Promise<T | undefined> => {
      if (inFlightKeysRef.current.has(key)) return Promise.resolve(undefined)
      if (throttleMs > 0) {
        const now = Date.now()
        const last = lastRunAtMapRef.current.get(key) ?? -Infinity
        if (now - last < throttleMs) {
          return Promise.resolve(undefined)
        }
        lastRunAtMapRef.current.set(key, now)
      }

      inFlightKeysRef.current.add(key)
      setBusyKeys(new Set(inFlightKeysRef.current))
      try {
        const result = task()
        if (
          result &&
          typeof (result as PromiseLike<T>).then === 'function'
        ) {
          return Promise.resolve(result).finally(() => {
            inFlightKeysRef.current.delete(key)
            if (mountedRef.current) {
              setBusyKeys(new Set(inFlightKeysRef.current))
            }
          })
        }
        inFlightKeysRef.current.delete(key)
        setBusyKeys(new Set(inFlightKeysRef.current))
        return Promise.resolve(result)
      } catch (error) {
        inFlightKeysRef.current.delete(key)
        if (mountedRef.current) {
          setBusyKeys(new Set(inFlightKeysRef.current))
        }
        return Promise.reject(error)
      }
    },
    [throttleMs],
  )

  const isBusy = useCallback((key: K) => busyKeys.has(key), [busyKeys])

  return { busyKeys, isBusy, runKeyed }
}

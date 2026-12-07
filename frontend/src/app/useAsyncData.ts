import { useCallback, useEffect, useState } from 'react'
import { isAbortError } from '../api/client'
import { getQueryCache, setQueryCache } from './queryCache'
import { subscribeSyncRefresh } from './realtimeSync'

export interface UseAsyncDataOptions {
  cacheKey?: string
}

export function useAsyncData<T>(
  loader: (signal: AbortSignal) => Promise<T>,
  options?: UseAsyncDataOptions,
) {
  const cacheKey = options?.cacheKey
  const initialCached = cacheKey ? getQueryCache<T>(cacheKey) : undefined

  const [data, setDataState] = useState<T | null>(
    () => initialCached?.data ?? null,
  )
  const [error, setError] = useState<string | null>(null)
  const [fetching, setFetching] = useState(true)
  const [settledLoader, setSettledLoader] = useState<
    ((signal: AbortSignal) => Promise<T>) | null
  >(() => (initialCached ? loader : null))
  const [trackedCacheKey, setTrackedCacheKey] = useState<string | undefined>(
    cacheKey,
  )
  const [version, setVersion] = useState(0)

  // cacheKey 变化时立即尝试同步命中内存 SWR 缓存，切页/切参数零白屏闪动
  if (cacheKey !== trackedCacheKey) {
    setTrackedCacheKey(cacheKey)
    const cached = cacheKey ? getQueryCache<T>(cacheKey) : undefined
    setDataState(cached ? cached.data : null)
    setError(null)
    setSettledLoader(() => (cached ? loader : null))
  }

  const setData = useCallback(
    (next: T | null) => {
      setDataState(next)
      if (cacheKey && next !== null) {
        setQueryCache(cacheKey, next)
      }
    },
    [cacheKey],
  )

  const reload = useCallback(() => {
    setFetching(true)
    setError(null)
    setVersion((value) => value + 1)
  }, [])

  // 收到远端设备实时 SSE 同步事件时静默刷新当前视图（不触发整页 loading 闪烁）
  useEffect(() => {
    return subscribeSyncRefresh(() => {
      setVersion((value) => value + 1)
    })
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    loader(controller.signal)
      .then((result) => {
        if (!active) return
        setDataState(result)
        setError(null)
        if (cacheKey) {
          setQueryCache(cacheKey, result)
        }
      })
      .catch((reason: unknown) => {
        if (!active || controller.signal.aborted || isAbortError(reason)) return
        setError(
          reason instanceof Error ? reason.message : '数据读取失败，请重试。',
        )
      })
      .finally(() => {
        if (active) {
          setSettledLoader(() => loader)
          setFetching(false)
        }
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [loader, cacheKey, version])

  const hasData = data !== null
  const isBusy = fetching || settledLoader !== loader

  return {
    data,
    error,
    // 已有 SWR 缓存数据时后台静默刷新，不触发整页 loading 闪烁
    loading: !hasData && isBusy,
    revalidating: hasData && isBusy,
    reload,
    setData,
  }
}

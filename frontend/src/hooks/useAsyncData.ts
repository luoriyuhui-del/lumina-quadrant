import { useCallback, useEffect, useRef, useState } from 'react'
import { isAbortError } from '../api/client'
import { getQueryCache, setQueryCache } from '@/stores/queryCache'
import { subscribeSyncRefresh } from '@/services/realtimeSync'

export interface UseAsyncDataOptions {
  cacheKey?: string
  /** 设为 false 时暂停自动拉取与后台同步（用于按视图懒加载） */
  enabled?: boolean
}

export function useAsyncData<T>(
  loader: (signal: AbortSignal) => Promise<T>,
  options?: UseAsyncDataOptions,
) {
  const cacheKey = options?.cacheKey
  const enabled = options?.enabled ?? true
  const initialCached = cacheKey ? getQueryCache<T>(cacheKey) : undefined

  const [data, setDataState] = useState<T | null>(
    () => initialCached?.data ?? null,
  )
  const [error, setError] = useState<string | null>(null)
  const [fetching, setFetching] = useState(enabled)
  const [settledLoader, setSettledLoader] = useState<
    ((signal: AbortSignal) => Promise<T>) | null
  >(() => (initialCached || !enabled ? loader : null))
  const [trackedCacheKey, setTrackedCacheKey] = useState<string | undefined>(
    cacheKey,
  )
  const [trackedEnabled, setTrackedEnabled] = useState(enabled)
  const [version, setVersion] = useState(0)

  // 请求序号与本地乐观写入版本号：防止在途慢响应覆盖更晚发生的乐观 setData 或乱序覆盖
  const seqRef = useRef(0)
  const localMutationVersionRef = useRef(0)

  // cacheKey 或 enabled 变化时立即同步命中 SWR 缓存或切入加载态，切页/切视图零闪动
  if (cacheKey !== trackedCacheKey || enabled !== trackedEnabled) {
    const keyChanged = cacheKey !== trackedCacheKey
    setTrackedCacheKey(cacheKey)
    setTrackedEnabled(enabled)
    const cached = cacheKey ? getQueryCache<T>(cacheKey) : undefined
    if (keyChanged) {
      setDataState(cached ? cached.data : null)
      setError(null)
    }
    setFetching(enabled)
    setSettledLoader(() => (cached || !enabled ? loader : null))
  }

  const setData = useCallback(
    (next: T | null) => {
      localMutationVersionRef.current += 1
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
    if (!enabled) return
    return subscribeSyncRefresh(() => {
      setVersion((value) => value + 1)
    })
  }, [enabled])

  useEffect(() => {
    if (!enabled) return

    const controller = new AbortController()
    const requestSeq = ++seqRef.current
    const mutationAtStart = localMutationVersionRef.current
    let active = true

    loader(controller.signal)
      .then((result) => {
        if (!active || requestSeq !== seqRef.current) return
        // 在途期间若发生了本地乐观写入（setData），丢弃旧快照避免回写覆盖
        if (localMutationVersionRef.current !== mutationAtStart) return
        setDataState(result)
        setError(null)
        if (cacheKey) {
          setQueryCache(cacheKey, result)
        }
      })
      .catch((reason: unknown) => {
        if (
          !active ||
          requestSeq !== seqRef.current ||
          controller.signal.aborted ||
          isAbortError(reason)
        ) {
          return
        }
        setError(
          reason instanceof Error ? reason.message : '数据读取失败，请重试。',
        )
      })
      .finally(() => {
        if (active && requestSeq === seqRef.current) {
          setSettledLoader(() => loader)
          setFetching(false)
        }
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [loader, cacheKey, version, enabled])

  const hasData = data !== null
  const isBusy = enabled && (fetching || settledLoader !== loader)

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

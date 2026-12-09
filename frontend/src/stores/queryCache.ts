interface CacheEntry<T = unknown> {
  data: T
  updatedAt: number
}

const MAX_CACHE_ENTRIES = 100
const cacheStore = new Map<string, CacheEntry>()

/**
 * SWR 内存查询缓存：切页时优先秒开上次缓存快照，同时由 useAsyncData 在后台静默拉取最新数据。
 */
export function getQueryCache<T>(key: string): CacheEntry<T> | undefined {
  return cacheStore.get(key) as CacheEntry<T> | undefined
}

export function setQueryCache<T>(key: string, data: T): void {
  if (cacheStore.has(key)) {
    cacheStore.delete(key)
  } else if (cacheStore.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cacheStore.keys().next().value
    if (oldestKey !== undefined) {
      cacheStore.delete(oldestKey)
    }
  }
  cacheStore.set(key, {
    data,
    updatedAt: Date.now(),
  })
}

/**
 * 登出、401 失效、切换账号或重置 Demo 时强制清空全部内存缓存，杜绝跨账号数据残留。
 */
export function clearQueryCache(): void {
  cacheStore.clear()
}

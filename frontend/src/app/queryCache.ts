interface CacheEntry<T = unknown> {
  data: T
  updatedAt: number
  stale: boolean
}

const MAX_CACHE_ENTRIES = 100
const cacheStore = new Map<string, CacheEntry>()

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
    stale: false,
  })
}

/**
 * 写操作成功后将受影响的缓存标记为 stale，切页时仍可秒开旧视图同时后台静默刷新。
 */
export function markQueryCacheStale(prefix?: string): void {
  for (const [key, entry] of cacheStore.entries()) {
    if (!prefix || key.startsWith(prefix)) {
      entry.stale = true
    }
  }
}

/**
 * 登出、401 失效、切换账号或重置 Demo 时强制清空全部内存缓存，杜绝跨账号数据残留。
 */
export function clearQueryCache(): void {
  cacheStore.clear()
}

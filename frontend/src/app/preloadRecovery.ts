const RELOAD_STORAGE_KEY = 'lumina:chunk-preload-reload-at'
const RELOAD_COOLDOWN_MS = 30_000

export interface PreloadRecoveryOptions {
  reload?: () => void
  now?: () => number
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
}

/**
 * 监听 Vite 动态分包预加载失败（常见于云端刚发新版、旧标签页请求到已清理的历史 Chunk）：
 * 在冷却窗口内最多自动静默刷新一次；若刷新后仍失败则交由 ErrorBoundary 展示友好降级卡片，避免死循环。
 */
export function installChunkPreloadRecovery(
  options: PreloadRecoveryOptions = {},
): () => void {
  const reload = options.reload ?? (() => window.location.reload())
  const now = options.now ?? (() => Date.now())
  const getStorage = () => {
    if (options.storage !== undefined) return options.storage
    try {
      return window.sessionStorage
    } catch {
      return null
    }
  }

  const handlePreloadError = (event: Event) => {
    const storage = getStorage()
    const current = now()
    let lastReloadAt: number
    try {
      const raw = storage?.getItem(RELOAD_STORAGE_KEY)
      lastReloadAt = raw ? Number(raw) : 0
    } catch {
      lastReloadAt = 0
    }

    if (
      Number.isFinite(lastReloadAt) &&
      lastReloadAt > 0 &&
      current - lastReloadAt < RELOAD_COOLDOWN_MS
    ) {
      return
    }

    event.preventDefault()
    try {
      storage?.setItem(RELOAD_STORAGE_KEY, String(current))
    } catch {
      // 隐私模式下忽略写入失败
    }
    reload()
  }

  window.addEventListener('vite:preloadError', handlePreloadError)
  return () => {
    window.removeEventListener('vite:preloadError', handlePreloadError)
  }
}

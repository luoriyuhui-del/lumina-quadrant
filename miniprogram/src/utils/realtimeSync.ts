import { apiBaseUrl, getMpClientId, getToken } from '@/api/http'

export interface MpSyncEvent {
  eventId: string
  userId: number
  resource: string
  action: string
  entityId: number | null
  date: string | null
  sourceClient: string | null
  timestamp: number
}

const BACKOFF_MS = [2000, 4000, 8000, 15000, 30000]
const DEBOUNCE_MS = 350

let activeUserId: number | null = null
let activeAbort: (() => void) | null = null
let reconnectTimer: ReturnType<typeof setTimeout> | null = null
let backgroundCloseTimer: ReturnType<typeof setTimeout> | null = null
let debounceTimer: ReturnType<typeof setTimeout> | null = null
let backoffIndex = 0
let closedByBackground = false
const pendingResources = new Set<string>()
const listeners = new Set<(resources: ReadonlySet<string>) => void>()

export { getMpClientId }

export function subscribeMpSyncRefresh(
  listener: (resources: ReadonlySet<string>) => void,
): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function broadcastRefresh(resource: string) {
  pendingResources.add(resource)
  if (debounceTimer !== null) return
  debounceTimer = setTimeout(() => {
    debounceTimer = null
    const snapshot = new Set(pendingResources)
    pendingResources.clear()
    listeners.forEach((listener) => {
      try {
        listener(snapshot)
      } catch {
        // ignore
      }
    })
  }, DEBOUNCE_MS)
}

function parseSseChunk(buffer: string): string {
  const blocks = buffer.split(/\r?\n\r?\n/)
  const rest = blocks.pop() ?? ''
  for (const block of blocks) {
    if (!block.trim() || block.startsWith(':')) continue
    let eventName = 'message'
    const dataLines: string[] = []
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim()
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
    }
    if (eventName === 'connected') {
      backoffIndex = 0
      continue
    }
    if (eventName === 'sync' && dataLines.length > 0) {
      try {
        const parsed = JSON.parse(dataLines.join('\n')) as MpSyncEvent
        if (parsed.sourceClient && parsed.sourceClient === getMpClientId()) {
          continue
        }
        if (parsed.resource) {
          broadcastRefresh(parsed.resource)
        }
      } catch {
        // ignore malformed event
      }
    }
  }
  return rest
}

function scheduleReconnect() {
  if (activeUserId === null) return
  if (reconnectTimer !== null) {
    clearTimeout(reconnectTimer)
  }
  const delay = BACKOFF_MS[Math.min(backoffIndex, BACKOFF_MS.length - 1)]
  backoffIndex += 1
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null
    connectH5Stream()
  }, delay)
}

function connectH5Stream() {
  /* #ifdef H5 */
  if (activeUserId === null) return
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return
  const token = getToken()
  if (!token) return

  activeAbort?.()
  const controller = new AbortController()
  activeAbort = () => controller.abort()

  const url = `${apiBaseUrl()}/api/sync/events?clientId=${encodeURIComponent(getMpClientId())}`
  void fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'text/event-stream',
      'X-Lumina-Client-Id': getMpClientId(),
    },
    signal: controller.signal,
  })
    .then(async (res) => {
      if (!res.ok || !res.body) {
        if (res.status !== 401) scheduleReconnect()
        return
      }
      backoffIndex = 0
      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      try {
        while (true) {
          const { value, done } = await reader.read()
          if (done) break
          buffer = parseSseChunk(buffer + decoder.decode(value, { stream: true }))
        }
      } finally {
        reader.releaseLock()
      }
      if (!controller.signal.aborted) {
        scheduleReconnect()
      }
    })
    .catch(() => {
      if (!controller.signal.aborted) {
        scheduleReconnect()
      }
    })
  /* #endif */
}

/* #ifdef H5 */
function handleOnline() {
  if (activeUserId === null) return
  backoffIndex = 0
  connectH5Stream()
}

function handleVisibility() {
  if (activeUserId === null) return
  if (document.visibilityState === 'hidden') {
    // 保留 60 秒活跃连接以支持多标签页/分屏实时同步，长时间后台再断开省电
    if (backgroundCloseTimer !== null) clearTimeout(backgroundCloseTimer)
    backgroundCloseTimer = setTimeout(() => {
      backgroundCloseTimer = null
      closedByBackground = true
      activeAbort?.()
      activeAbort = null
      if (reconnectTimer !== null) {
        clearTimeout(reconnectTimer)
        reconnectTimer = null
      }
    }, 60_000)
  } else {
    if (backgroundCloseTimer !== null) {
      clearTimeout(backgroundCloseTimer)
      backgroundCloseTimer = null
    }
    if (closedByBackground || !activeAbort) {
      closedByBackground = false
      backoffIndex = 0
      connectH5Stream()
      broadcastRefresh('ALL')
    }
  }
}
/* #endif */

export function startMpRealtimeSync(userId: number): void {
  if (activeUserId === userId && activeAbort) return
  stopMpRealtimeSync()
  activeUserId = userId
  backoffIndex = 0
  /* #ifdef H5 */
  if (typeof window !== 'undefined') {
    window.addEventListener('online', handleOnline)
    document.addEventListener('visibilitychange', handleVisibility)
  }
  connectH5Stream()
  /* #endif */
}

export function stopMpRealtimeSync(): void {
  activeUserId = null
  closedByBackground = false
  activeAbort?.()
  activeAbort = null
  if (backgroundCloseTimer !== null) {
    clearTimeout(backgroundCloseTimer)
    backgroundCloseTimer = null
  }
  if (reconnectTimer !== null) {
    clearTimeout(reconnectTimer)
    reconnectTimer = null
  }
  if (debounceTimer !== null) {
    clearTimeout(debounceTimer)
    debounceTimer = null
  }
  pendingResources.clear()
  /* #ifdef H5 */
  if (typeof window !== 'undefined') {
    window.removeEventListener('online', handleOnline)
    document.removeEventListener('visibilitychange', handleVisibility)
  }
  /* #endif */
}

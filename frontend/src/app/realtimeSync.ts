import { markQueryCacheStale } from './queryCache'

export type SyncConnectionState = 'idle' | 'connecting' | 'connected' | 'offline' | 'reconnecting'

export interface SyncEventPayload {
  eventId: string
  userId: number
  resource: 'TASK' | 'REVIEW' | 'REST_DAY' | 'FOCUS' | 'BRIEFING' | 'DEMO_RESET' | string
  action: string
  entityId: number | null
  date: string | null
  sourceClient: string | null
  timestamp: number
}

const CLIENT_ID_KEY = 'lumina_client_id'
const BACKOFF_DELAYS_MS = [2_000, 4_000, 8_000, 15_000, 30_000]
const REFRESH_DEBOUNCE_MS = 350

let cachedClientId: string | null = null
let activeSource: EventSource | null = null
let activeUserId: number | null = null
let reconnectTimer: number | null = null
let debounceTimer: number | null = null
let backoffIndex = 0
let connectionState: SyncConnectionState = 'idle'
const pendingResources = new Set<string>()
const seenEventIds = new Set<string>()

const stateListeners = new Set<(state: SyncConnectionState) => void>()
const refreshListeners = new Set<(resources: ReadonlySet<string>) => void>()

export function getClientId(): string {
  if (cachedClientId) return cachedClientId
  try {
    const existing = sessionStorage.getItem(CLIENT_ID_KEY)
    if (existing && /^[A-Za-z0-9._-]{4,64}$/.test(existing)) {
      cachedClientId = existing
      return existing
    }
  } catch {
    // ignore storage errors
  }
  const generated = `web-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  cachedClientId = generated
  try {
    sessionStorage.setItem(CLIENT_ID_KEY, generated)
  } catch {
    // ignore
  }
  return generated
}

export function getSyncConnectionState(): SyncConnectionState {
  return connectionState
}

function setConnectionState(next: SyncConnectionState) {
  if (connectionState === next) return
  connectionState = next
  stateListeners.forEach((listener) => {
    try {
      listener(next)
    } catch {
      // ignore
    }
  })
}

export function subscribeSyncState(listener: (state: SyncConnectionState) => void): () => void {
  stateListeners.add(listener)
  listener(connectionState)
  return () => {
    stateListeners.delete(listener)
  }
}

export function subscribeSyncRefresh(
  listener: (resources: ReadonlySet<string>) => void,
): () => void {
  refreshListeners.add(listener)
  return () => {
    refreshListeners.delete(listener)
  }
}

function invalidateCacheForResource(resource: string) {
  switch (resource) {
    case 'TASK':
      markQueryCacheStale('today')
      markQueryCacheStale('tasks')
      markQueryCacheStale('trends')
      break
    case 'REVIEW':
      markQueryCacheStale('review')
      markQueryCacheStale('trends')
      break
    case 'REST_DAY':
      markQueryCacheStale('today')
      markQueryCacheStale('trends')
      break
    case 'FOCUS':
      markQueryCacheStale('today')
      markQueryCacheStale('trends')
      break
    case 'BRIEFING':
      markQueryCacheStale('today')
      break
    default:
      markQueryCacheStale()
      break
  }
}

function scheduleRefreshBroadcast(resource: string) {
  pendingResources.add(resource)
  if (debounceTimer !== null) return
  debounceTimer = window.setTimeout(() => {
    debounceTimer = null
    const snapshot = new Set(pendingResources)
    pendingResources.clear()
    refreshListeners.forEach((listener) => {
      try {
        listener(snapshot)
      } catch {
        // ignore
      }
    })
  }, REFRESH_DEBOUNCE_MS)
}

export function handleIncomingSyncEvent(payload: SyncEventPayload): boolean {
  if (!payload || !payload.resource) return false
  if (payload.sourceClient && payload.sourceClient === getClientId()) {
    return false
  }
  if (payload.eventId) {
    if (seenEventIds.has(payload.eventId)) return false
    seenEventIds.add(payload.eventId)
    if (seenEventIds.size > 200) {
      const oldest = seenEventIds.values().next().value
      if (oldest) seenEventIds.delete(oldest)
    }
  }
  invalidateCacheForResource(payload.resource)
  scheduleRefreshBroadcast(payload.resource)
  return true
}

function clearReconnectTimer() {
  if (reconnectTimer !== null) {
    window.clearTimeout(reconnectTimer)
    reconnectTimer = null
  }
}

function closeActiveSource() {
  if (activeSource) {
    activeSource.close()
    activeSource = null
  }
}

function connectNow() {
  if (activeUserId === null) return
  if (typeof EventSource === 'undefined') return
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    setConnectionState('offline')
    return
  }

  clearReconnectTimer()
  closeActiveSource()
  setConnectionState(backoffIndex === 0 ? 'connecting' : 'reconnecting')

  const url = `/api/sync/events?clientId=${encodeURIComponent(getClientId())}`
  const source = new EventSource(url, { withCredentials: true })
  activeSource = source

  source.addEventListener('connected', () => {
    backoffIndex = 0
    setConnectionState('connected')
  })

  source.addEventListener('sync', (event) => {
    try {
      const parsed = JSON.parse((event as MessageEvent<string>).data) as SyncEventPayload
      handleIncomingSyncEvent(parsed)
    } catch {
      // ignore malformed payloads
    }
  })

  source.onerror = () => {
    closeActiveSource()
    if (activeUserId === null) return
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setConnectionState('offline')
      return
    }
    setConnectionState('reconnecting')
    const delay = BACKOFF_DELAYS_MS[Math.min(backoffIndex, BACKOFF_DELAYS_MS.length - 1)]
    backoffIndex += 1
    clearReconnectTimer()
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null
      connectNow()
    }, delay)
  }
}

function onOnline() {
  if (activeUserId === null) return
  backoffIndex = 0
  connectNow()
}

function onOffline() {
  clearReconnectTimer()
  closeActiveSource()
  if (activeUserId !== null) {
    setConnectionState('offline')
  }
}

export function startRealtimeSync(userId: number): () => void {
  if (activeUserId === userId && activeSource) {
    return () => stopRealtimeSync()
  }
  stopRealtimeSync()
  activeUserId = userId
  backoffIndex = 0
  if (typeof window !== 'undefined') {
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
  }
  connectNow()
  return () => stopRealtimeSync()
}

export function stopRealtimeSync(): void {
  activeUserId = null
  clearReconnectTimer()
  closeActiveSource()
  if (debounceTimer !== null) {
    window.clearTimeout(debounceTimer)
    debounceTimer = null
  }
  pendingResources.clear()
  if (typeof window !== 'undefined') {
    window.removeEventListener('online', onOnline)
    window.removeEventListener('offline', onOffline)
  }
  setConnectionState('idle')
}

export function resetRealtimeSyncForTest(): void {
  stopRealtimeSync()
  seenEventIds.clear()
  cachedClientId = null
}

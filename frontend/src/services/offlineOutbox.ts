import { generateIdempotencyKey } from '../api/client'
import type { CreateTaskPayload } from '../api/types'

export interface OfflineTaskEntry {
  localId: string
  idempotencyKey: string
  userId: number
  payload: CreateTaskPayload
  createdAt: number
  attempts: number
  lastError: string | null
}

const STORAGE_PREFIX = 'lumina_offline_outbox_v1:'
const MAX_OUTBOX_ITEMS = 50

const listeners = new Set<() => void>()
const flushingUsers = new Set<number>()

function storageKey(userId: number): string {
  return `${STORAGE_PREFIX}${userId}`
}

function notify() {
  listeners.forEach((listener) => {
    try {
      listener()
    } catch {
      // ignore subscriber errors
    }
  })
}

function readEntries(userId: number): OfflineTaskEntry[] {
  if (typeof localStorage === 'undefined') return []
  try {
    const raw = localStorage.getItem(storageKey(userId))
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as OfflineTaskEntry[]) : []
  } catch {
    return []
  }
}

function writeEntries(userId: number, entries: OfflineTaskEntry[]): void {
  if (typeof localStorage === 'undefined') return
  try {
    if (entries.length === 0) {
      localStorage.removeItem(storageKey(userId))
    } else {
      localStorage.setItem(storageKey(userId), JSON.stringify(entries.slice(-MAX_OUTBOX_ITEMS)))
    }
  } catch {
    // 隐私模式或配额不足时静默降级
  }
  notify()
}

export function listOfflineTasks(userId: number | null | undefined): OfflineTaskEntry[] {
  if (!userId) return []
  return readEntries(userId)
}

export function enqueueOfflineTask(
  userId: number,
  payload: CreateTaskPayload,
  idempotencyKey = generateIdempotencyKey(),
): OfflineTaskEntry {
  const entry: OfflineTaskEntry = {
    localId: `off-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    idempotencyKey,
    userId,
    payload,
    createdAt: Date.now(),
    attempts: 0,
    lastError: null,
  }
  const current = readEntries(userId)
  writeEntries(userId, [...current, entry])
  return entry
}

export function removeOfflineTask(userId: number, localId: string): void {
  const next = readEntries(userId).filter((item) => item.localId !== localId)
  writeEntries(userId, next)
}

export function clearOfflineTasks(userId: number): void {
  writeEntries(userId, [])
}

export function subscribeOfflineOutbox(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export interface FlushOutboxResult {
  synced: number
  remaining: number
  stoppedByNetwork: boolean
  stoppedByAuth: boolean
}

export async function flushOfflineOutbox(
  userId: number,
  sender: (payload: CreateTaskPayload, idempotencyKey: string) => Promise<unknown>,
  isNetworkError: (reason: unknown) => boolean,
  isAuthError: (reason: unknown) => boolean,
): Promise<FlushOutboxResult> {
  if (flushingUsers.has(userId)) {
    return {
      synced: 0,
      remaining: readEntries(userId).length,
      stoppedByNetwork: false,
      stoppedByAuth: false,
    }
  }
  const initial = readEntries(userId)
  if (initial.length === 0) {
    return { synced: 0, remaining: 0, stoppedByNetwork: false, stoppedByAuth: false }
  }

  flushingUsers.add(userId)
  let synced = 0
  let stoppedByNetwork = false
  let stoppedByAuth = false

  try {
    for (const item of initial) {
      // 再次检查条目是否仍存在（可能被用户手动删除）
      const live = readEntries(userId)
      if (!live.some((candidate) => candidate.localId === item.localId)) {
        continue
      }
      try {
        await sender(item.payload, item.idempotencyKey || item.localId)
        synced += 1
        const afterSuccess = readEntries(userId).filter((c) => c.localId !== item.localId)
        writeEntries(userId, afterSuccess)
      } catch (reason) {
        if (isAuthError(reason)) {
          stoppedByAuth = true
          break
        }
        if (isNetworkError(reason)) {
          stoppedByNetwork = true
          break
        }
        const message = reason instanceof Error ? reason.message : '同步失败，可稍后重试'
        const updated = readEntries(userId).map((c) =>
          c.localId === item.localId
            ? { ...c, attempts: c.attempts + 1, lastError: message }
            : c,
        )
        writeEntries(userId, updated)
      }
    }
    return {
      synced,
      remaining: readEntries(userId).length,
      stoppedByNetwork,
      stoppedByAuth,
    }
  } finally {
    flushingUsers.delete(userId)
  }
}

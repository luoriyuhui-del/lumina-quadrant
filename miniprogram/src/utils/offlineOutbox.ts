import { generateMpIdempotencyKey } from '@/api/http'
import type { CreateTaskPayload } from '@/api/types'

export interface MpOfflineTaskEntry {
  localId: string
  idempotencyKey: string
  userId: number
  payload: CreateTaskPayload
  createdAt: number
  attempts: number
  lastError: string | null
}

const STORAGE_PREFIX = 'lumina_mp_offline_outbox_v1:'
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
      // ignore
    }
  })
}

function readEntries(userId: number): MpOfflineTaskEntry[] {
  try {
    const raw = uni.getStorageSync(storageKey(userId))
    if (!raw) return []
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
    return Array.isArray(parsed) ? (parsed as MpOfflineTaskEntry[]) : []
  } catch {
    return []
  }
}

function writeEntries(userId: number, entries: MpOfflineTaskEntry[]): void {
  try {
    if (entries.length === 0) {
      uni.removeStorageSync(storageKey(userId))
    } else {
      uni.setStorageSync(
        storageKey(userId),
        JSON.stringify(entries.slice(-MAX_OUTBOX_ITEMS)),
      )
    }
  } catch {
    // ignore storage errors
  }
  notify()
}

export function listMpOfflineTasks(userId: number | null | undefined): MpOfflineTaskEntry[] {
  if (!userId) return []
  return readEntries(userId)
}

export function enqueueMpOfflineTask(
  userId: number,
  payload: CreateTaskPayload,
  idempotencyKey = generateMpIdempotencyKey(),
): MpOfflineTaskEntry {
  const entry: MpOfflineTaskEntry = {
    localId: `mp-off-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    idempotencyKey,
    userId,
    payload,
    createdAt: Date.now(),
    attempts: 0,
    lastError: null,
  }
  writeEntries(userId, [...readEntries(userId), entry])
  return entry
}

export function removeMpOfflineTask(userId: number, localId: string): void {
  writeEntries(
    userId,
    readEntries(userId).filter((item) => item.localId !== localId),
  )
}

export function subscribeMpOutbox(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export async function flushMpOfflineOutbox(
  userId: number,
  sender: (payload: CreateTaskPayload, idempotencyKey: string) => Promise<unknown>,
  isNetworkError: (reason: unknown) => boolean,
  isAuthError: (reason: unknown) => boolean,
): Promise<{ synced: number; remaining: number }> {
  if (flushingUsers.has(userId)) {
    return { synced: 0, remaining: readEntries(userId).length }
  }
  const initial = readEntries(userId)
  if (initial.length === 0) {
    return { synced: 0, remaining: 0 }
  }

  flushingUsers.add(userId)
  let synced = 0
  try {
    for (const item of initial) {
      if (!readEntries(userId).some((c) => c.localId === item.localId)) continue
      try {
        await sender(item.payload, item.idempotencyKey || item.localId)
        synced += 1
        writeEntries(
          userId,
          readEntries(userId).filter((c) => c.localId !== item.localId),
        )
      } catch (reason) {
        if (isAuthError(reason) || isNetworkError(reason)) {
          break
        }
        const message = reason instanceof Error ? reason.message : '同步失败'
        writeEntries(
          userId,
          readEntries(userId).map((c) =>
            c.localId === item.localId
              ? { ...c, attempts: c.attempts + 1, lastError: message }
              : c,
          ),
        )
      }
    }
    return { synced, remaining: readEntries(userId).length }
  } finally {
    flushingUsers.delete(userId)
  }
}

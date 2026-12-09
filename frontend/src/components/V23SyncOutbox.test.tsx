import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthValue } from '@/contexts/auth'
import {
  clearOfflineTasks,
  enqueueOfflineTask,
  flushOfflineOutbox,
  listOfflineTasks,
} from '@/services/offlineOutbox'
import {
  getClientId,
  handleIncomingSyncEvent,
  resetRealtimeSyncForTest,
  subscribeSyncRefresh,
} from '@/services/realtimeSync'
import { ApiError } from '../api/client'
import { CaptureBar } from './CaptureBar'

const mockAuth: AuthValue = {
  user: { id: 88, username: 'sync_user', displayName: '测试用户', demo: true },
  loading: false,
  login: vi.fn(),
  register: vi.fn(),
  startDemo: vi.fn(),
  resetDemo: vi.fn(),
  logout: vi.fn(),
}

describe('Lumina 2.3 Offline Outbox & Realtime Sync', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    resetRealtimeSyncForTest()
    vi.useRealTimers()
  })

  afterEach(() => {
    clearOfflineTasks(88)
    vi.restoreAllMocks()
  })

  it('queues offline tasks per user, flushes in order, and protects queue on 401', async () => {
    enqueueOfflineTask(88, {
      title: '离线灵感一',
      notes: null,
      important: true,
      urgent: false,
      plannedDate: '2026-12-07',
    })
    enqueueOfflineTask(88, {
      title: '离线灵感二',
      notes: null,
      important: false,
      urgent: true,
      plannedDate: '2026-12-07',
    })
    // 用户隔离校验
    expect(listOfflineTasks(99)).toHaveLength(0)
    expect(listOfflineTasks(88)).toHaveLength(2)

    // 遇 401 暂停并完整保留队列
    const authFailRes = await flushOfflineOutbox(
      88,
      async () => {
        throw new ApiError(401, 'UNAUTHORIZED', '请先登录')
      },
      () => false,
      (err) => err instanceof ApiError && err.status === 401,
    )
    expect(authFailRes.stoppedByAuth).toBe(true)
    expect(listOfflineTasks(88)).toHaveLength(2)

    // 正常联网顺序重放
    const sentTitles: string[] = []
    const okRes = await flushOfflineOutbox(
      88,
      async (payload) => {
        sentTitles.push(payload.title)
      },
      () => false,
      () => false,
    )
    expect(okRes.synced).toBe(2)
    expect(okRes.remaining).toBe(0)
    expect(sentTitles).toEqual(['离线灵感一', '离线灵感二'])
  })

  it('captures into offline outbox when navigator is offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const onCreated = vi.fn()

    render(
      <AuthContext.Provider value={mockAuth}>
        <CaptureBar onCreated={onCreated} />
      </AuthContext.Provider>,
    )

    const input = screen.getByLabelText('快速捕捉任务')
    fireEvent.change(input, { target: { value: '地铁里想到的架构重构点子' } })
    fireEvent.submit(input.closest('form')!)

    await waitFor(() => {
      expect(listOfflineTasks(88)).toHaveLength(1)
    })
    expect(listOfflineTasks(88)[0].payload.title).toBe('地铁里想到的架构重构点子')
    expect(onCreated).not.toHaveBeenCalled()
  })

  it('filters self-echo sync events and debounces remote refresh broadcasts', () => {
    vi.useFakeTimers()
    const myClient = getClientId()
    const notified: string[][] = []
    const unsub = subscribeSyncRefresh((resources) => {
      notified.push(Array.from(resources))
    })

    // 本端回声被忽略
    const selfAccepted = handleIncomingSyncEvent({
      eventId: 'evt-self-1',
      userId: 88,
      resource: 'TASK',
      action: 'CREATED',
      entityId: 1,
      date: null,
      sourceClient: myClient,
      timestamp: Date.now(),
    })
    expect(selfAccepted).toBe(false)

    // 远端连续两个事件合并为一次防抖刷新
    const remote1 = handleIncomingSyncEvent({
      eventId: 'evt-remote-1',
      userId: 88,
      resource: 'TASK',
      action: 'CREATED',
      entityId: 2,
      date: null,
      sourceClient: 'mp-mobile-99',
      timestamp: Date.now(),
    })
    const remote2 = handleIncomingSyncEvent({
      eventId: 'evt-remote-2',
      userId: 88,
      resource: 'REST_DAY',
      action: 'ENABLED',
      entityId: null,
      date: '2026-12-07',
      sourceClient: 'mp-mobile-99',
      timestamp: Date.now(),
    })
    expect(remote1).toBe(true)
    expect(remote2).toBe(true)

    act(() => {
      vi.advanceTimersByTime(400)
    })
    expect(notified).toHaveLength(1)
    expect(notified[0]).toContain('TASK')
    expect(notified[0]).toContain('REST_DAY')

    unsub()
  })
})

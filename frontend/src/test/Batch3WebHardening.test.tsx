import { useCallback, useState } from 'react'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { useAsyncData } from '@/hooks/useAsyncData'
import {
  clearOfflineTasks,
  enqueueOfflineTask,
  flushOfflineOutbox,
  listOfflineTasks,
} from '@/services/offlineOutbox'
import { clearQueryCache } from '@/stores/queryCache'

describe('Batch 3 Web failure-path hardening', () => {
  beforeEach(() => {
    clearQueryCache()
    localStorage.clear()
    vi.clearAllMocks()
  })

  it('M11: discards stale in-flight GET response after optimistic setData', async () => {
    let resolveStale!: (value: string) => void
    const loader = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          resolveStale = resolve
        }),
    )

    function Harness() {
      const stableLoader = useCallback(() => loader(), [])
      const { data, setData } = useAsyncData(stableLoader, {
        cacheKey: 'm11:test',
      })
      return (
        <div>
          <span data-testid="val">{data ?? 'empty'}</span>
          <button type="button" onClick={() => setData('optimistic-value')}>
            乐观更新
          </button>
        </div>
      )
    }

    const user = userEvent.setup()
    render(<Harness />)
    expect(loader).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: '乐观更新' }))
    expect(screen.getByTestId('val')).toHaveTextContent('optimistic-value')

    await act(async () => {
      resolveStale('stale-server-snapshot')
      await Promise.resolve()
    })
    expect(screen.getByTestId('val')).toHaveTextContent('optimistic-value')
  })

  it('M13: keeps ConfirmDialog mounted to invoke close() and restores trigger focus', async () => {
    function Harness() {
      const [open, setOpen] = useState(false)
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            打开确认框
          </button>
          <ConfirmDialog
            open={open}
            title="确认操作"
            detail="测试焦点归还"
            confirmLabel="确定"
            onConfirm={() => setOpen(false)}
            onClose={() => setOpen(false)}
          />
        </div>
      )
    }

    const user = userEvent.setup()
    render(<Harness />)
    const trigger = screen.getByRole('button', { name: '打开确认框' })
    await user.click(trigger)
    expect(await screen.findByText('测试焦点归还')).toBeVisible()

    await user.click(screen.getByRole('button', { name: '返回' }))
    await waitFor(() =>
      expect(screen.queryByText('测试焦点归还')).not.toBeInTheDocument(),
    )
    expect(document.activeElement).toBe(trigger)
  })

  it('M14: persists and forwards the original idempotencyKey across offline outbox replays', async () => {
    clearOfflineTasks(42)
    const entry = enqueueOfflineTask(
      42,
      {
        title: '断网速记任务',
        notes: null,
        important: true,
        urgent: false,
        plannedDate: '2026-12-09',
      },
      'idem-fixed-key-123',
    )
    expect(entry.idempotencyKey).toBe('idem-fixed-key-123')
    expect(listOfflineTasks(42)[0]?.idempotencyKey).toBe('idem-fixed-key-123')

    const sender = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('network down'))
      .mockResolvedValueOnce({ id: 1 })

    const first = await flushOfflineOutbox(
      42,
      sender,
      (err) => err instanceof TypeError,
      () => false,
    )
    expect(first.stoppedByNetwork).toBe(true)
    expect(first.remaining).toBe(1)

    const second = await flushOfflineOutbox(
      42,
      sender,
      (err) => err instanceof TypeError,
      () => false,
    )
    expect(second.synced).toBe(1)
    expect(second.remaining).toBe(0)
    expect(sender).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ title: '断网速记任务' }),
      'idem-fixed-key-123',
    )
    expect(sender).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ title: '断网速记任务' }),
      'idem-fixed-key-123',
    )
  })
})

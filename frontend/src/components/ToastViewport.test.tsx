import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearToasts, toast } from '@/stores/toast'
import { ToastViewport } from './ToastViewport'

describe('ToastViewport', () => {
  afterEach(() => {
    clearToasts()
    vi.useRealTimers()
  })

  it('displays toast notifications, executes undo action, and auto-dismisses', async () => {
    vi.useFakeTimers()
    const onUndo = vi.fn()

    render(<ToastViewport />)

    act(() => {
      toast.info('已取消任务', '整理季度复盘', {
        action: { label: '撤销', onClick: onUndo },
      })
    })

    expect(screen.getByText('已取消任务')).toBeVisible()
    expect(screen.getByText('整理季度复盘')).toBeVisible()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '撤销' }))
    })
    expect(onUndo).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('已取消任务')).not.toBeInTheDocument()

    act(() => {
      toast.ai('AI 拆解完成', '共生成 3 条任务建议', { durationMs: 1500 })
    })
    expect(screen.getByText('AI 拆解完成')).toBeVisible()

    act(() => {
      vi.advanceTimersByTime(1600)
    })
    expect(screen.queryByText('AI 拆解完成')).not.toBeInTheDocument()
  })
})

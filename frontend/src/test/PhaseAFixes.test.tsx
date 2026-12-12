import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api/client'
import type { Task } from '../api/types'
import { downloadTextFile } from '@/lib/exporters'
import { validateTaskTitle } from '@/lib/taskValidation'
import { AiStatusPopover } from '../components/AiStatusPopover'
import { Button } from '../components/Button'
import { CaptureBar } from '../components/CaptureBar'
import { FocusTimer } from '../components/FocusTimer'

vi.mock('../api/client', async () => {
  const actual =
    await vi.importActual<typeof import('../api/client')>('../api/client')
  return {
    ...actual,
    api: {
      ...actual.api,
      createTask: vi.fn(),
      taskAction: vi.fn(),
      aiStatus: vi.fn(),
      recordFocusSession: vi.fn().mockResolvedValue(undefined),
    },
  }
})

function sampleTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 101,
    title: '学习前端 HTML 知识点',
    notes: null,
    firstStep: null,
    important: true,
    urgent: false,
    quadrant: 'Q2',
    plannedDate: '2026-12-09',
    repeat: { freq: 'never', rrule: null },
    subtasks: [],
    estimateMinutes: 25,
    reminder: { preset: 'off', minutesBefore: null, notifyAt: null },
    due: { preset: 'exact', date: '2026-12-09', at: null },
    tags: [],
    dependsOn: [],
    order: 1024,
    status: 'TODO',
    postponeCount: 0,
    startedAt: null,
    completedAt: null,
    createdAt: '2026-12-09T01:00:00Z',
    updatedAt: '2026-12-09T01:00:00Z',
    ...overrides,
  }
}

describe('Phase A regressions', () => {
  afterEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    sessionStorage.clear()
  })

  it('rejects single-char, punctuation-only, and repeated ASCII titles in validator and CaptureBar', async () => {
    expect(validateTaskTitle('a')).toContain('至少需要 2 个有效文字或数字')
    expect(validateTaskTitle('吃')).toContain('至少需要 2 个有效文字或数字')
    expect(validateTaskTitle('...')).toContain('至少需要 2 个有效文字或数字')
    expect(validateTaskTitle('111')).toContain('不能是无意义的重复字符')
    expect(validateTaskTitle('整理周报')).toBeNull()

    const user = userEvent.setup()
    render(<CaptureBar onCreated={vi.fn()} />)
    const input = screen.getByLabelText('快速捕捉任务')
    await user.type(input, '吃{Enter}')

    expect(
      screen.getByText('任务标题至少需要 2 个有效文字或数字，请写具体一点。'),
    ).toBeVisible()
    expect(api.createTask).not.toHaveBeenCalled()
  })

  it('guards Button against repeated clicks during slow async requests (>1s) and exposes loading state', async () => {
    const user = userEvent.setup()
    let resolveReq!: () => void
    const handler = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveReq = resolve
        }),
    )

    render(
      <Button throttleMs={0} onClick={handler}>
        提交慢接口
      </Button>,
    )

    const btn = screen.getByRole('button', { name: '提交慢接口' })
    await user.click(btn)
    await user.click(btn)
    await user.click(btn)

    expect(handler).toHaveBeenCalledTimes(1)
    expect(btn).toBeDisabled()
    expect(btn).toHaveAttribute('aria-busy', 'true')
    expect(btn.className).toContain('is-loading')

    resolveReq()
    await waitFor(() => expect(btn).not.toBeDisabled())
  })

  it('requires confirmation before completing or stopping an active FocusTimer', async () => {
    const user = userEvent.setup()
    const task = sampleTask()
    vi.mocked(api.taskAction)
      .mockResolvedValueOnce({
        ...task,
        status: 'IN_PROGRESS',
        startedAt: new Date().toISOString(),
      })
      .mockResolvedValueOnce({
        ...task,
        status: 'TODO',
        startedAt: null,
      })
    const onClose = vi.fn()
    const onCompleted = vi.fn()

    render(
      <FocusTimer
        tasks={[task]}
        quadrant={{ id: 'Q2', title: '重要不紧急' }}
        pinnedTaskId={task.id}
        onClose={onClose}
        onCompleted={onCompleted}
      />,
    )

    await user.click(screen.getByRole('button', { name: /先做 2 分钟/ }))
    await waitFor(() =>
      expect(api.taskAction).toHaveBeenCalledWith(task.id, 'start'),
    )

    // 点击「暂停」应立即暂停（无需长按），点击「继续」恢复运行
    await user.click(screen.getByRole('button', { name: '暂停' }))
    expect(screen.getByRole('button', { name: '继续' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: '继续' }))
    expect(screen.getByRole('button', { name: '暂停' })).toBeVisible()

    // 点击「完成这件」应先弹二次确认，而不是直接调用 complete 接口
    await user.click(screen.getByRole('button', { name: '完成这件' }))
    expect(screen.getByText('确认完成这项任务？')).toBeVisible()
    expect(api.taskAction).not.toHaveBeenCalledWith(task.id, 'complete')

    await user.click(screen.getByRole('button', { name: '再看看' }))
    expect(api.taskAction).not.toHaveBeenCalledWith(task.id, 'complete')

    // 点击「退出」应先弹二次确认，取消则保留专注
    await user.click(screen.getByRole('button', { name: '退出' }))
    expect(screen.getByText('确认停止并退出本次专注？')).toBeVisible()
    expect(onClose).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: '停止并退出' }))
    await waitFor(() =>
      expect(api.taskAction).toHaveBeenCalledWith(task.id, 'stop'),
    )
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('asks for confirmation before switching task in FocusTimer and stops the previous IN_PROGRESS task', async () => {
    const user = userEvent.setup()
    const firstTask: Task = {
      ...sampleTask(),
      id: 101,
      title: '收衣服',
      status: 'IN_PROGRESS',
      startedAt: new Date().toISOString(),
    }
    const secondTask: Task = {
      ...sampleTask(),
      id: 102,
      title: '去外面赶集',
      status: 'TODO',
      startedAt: null,
    }
    const stoppedFirst: Task = {
      ...firstTask,
      status: 'TODO',
      startedAt: null,
    }
    vi.mocked(api.taskAction).mockResolvedValue(stoppedFirst)
    const onClose = vi.fn()
    const onCompleted = vi.fn()

    render(
      <FocusTimer
        tasks={[firstTask, secondTask]}
        quadrant={{ id: 'Q3', title: '不重要但紧急' }}
        pinnedTaskId={firstTask.id}
        onClose={onClose}
        onCompleted={onCompleted}
      />,
    )

    expect(screen.getByText('收衣服')).toBeVisible()
    await user.click(screen.getByRole('button', { name: /先做 2 分钟/ }))

    // 点击「换一件」必须先弹出确认框，不直接切换也不直接调 stop
    await user.click(screen.getByRole('button', { name: '换一件' }))
    expect(screen.getByText('确认停止当前任务并换一件？')).toBeVisible()
    expect(api.taskAction).not.toHaveBeenCalled()

    // 取消切换仍留在原任务
    await user.click(screen.getByRole('button', { name: '继续当前任务' }))
    expect(screen.getByText('收衣服')).toBeVisible()
    expect(api.taskAction).not.toHaveBeenCalled()

    // 再次点击并确认：先调用 stop 暂停原任务计时，再切换到下一件
    await user.click(screen.getByRole('button', { name: '换一件' }))
    await user.click(screen.getByRole('button', { name: '停止并换一件' }))

    await waitFor(() =>
      expect(api.taskAction).toHaveBeenCalledWith(101, 'stop'),
    )
    expect(onCompleted).toHaveBeenCalledWith(stoppedFirst)
    expect(await screen.findByText('去外面赶集')).toBeVisible()
  })

  it('resumes elapsed time when reopening an already-running IN_PROGRESS task and stops it on confirmed exit', async () => {
    const user = userEvent.setup()
    const twelveMinAgo = new Date(Date.now() - 12 * 60 * 1000 - 22 * 1000).toISOString()
    const runningTask: Task = {
      ...sampleTask(),
      id: 201,
      title: '收衣服',
      status: 'IN_PROGRESS',
      startedAt: twelveMinAgo,
    }
    const stoppedTask: Task = {
      ...runningTask,
      status: 'TODO',
      startedAt: null,
    }
    vi.mocked(api.taskAction).mockResolvedValue(stoppedTask)
    const onClose = vi.fn()
    const onCompleted = vi.fn()

    render(
      <FocusTimer
        tasks={[runningTask]}
        quadrant={{ id: 'Q3', title: '不重要但紧急' }}
        pinnedTaskId={runningTask.id}
        onClose={onClose}
        onCompleted={onCompleted}
      />,
    )

    // 直接延续 12:2x 计时，而不是回到 2 分钟旋钮重新开始
    expect(screen.queryByRole('button', { name: /先做 2 分钟/ })).toBeNull()
    expect(screen.getByText(/^12:2\d$/)).toBeVisible()
    expect(screen.getByRole('button', { name: '回到看板' })).toBeVisible()

    // 确认退出后应调用 stop 停掉任务页计时，并清空 sessionStorage
    await user.click(screen.getByRole('button', { name: '退出' }))
    await user.click(screen.getByRole('button', { name: '停止并退出' }))

    await waitFor(() =>
      expect(api.taskAction).toHaveBeenCalledWith(201, 'stop'),
    )
    expect(onCompleted).toHaveBeenCalledWith(stoppedTask)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('returns structured ok/failure status from downloadTextFile', () => {
    expect(downloadTextFile('a.md', '')).toEqual({
      ok: false,
      reason: '导出内容为空',
    })

    const origCreate = URL.createObjectURL
    const origRevoke = URL.revokeObjectURL
    URL.createObjectURL = vi.fn(() => 'blob:mock')
    URL.revokeObjectURL = vi.fn()
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {})
    try {
      expect(downloadTextFile('review.md', '# ok')).toEqual({
        ok: true,
        filename: 'review.md',
      })
      URL.createObjectURL = vi.fn(() => {
        throw new Error('blocked')
      })
      expect(downloadTextFile('review.md', '# ok')).toEqual({
        ok: false,
        reason: 'blocked',
      })
    } finally {
      clickSpy.mockRestore()
      URL.createObjectURL = origCreate
      URL.revokeObjectURL = origRevoke
    }
  })

  it('does not fetch /api/ai/status on mount and hides tooltip when sidebar is expanded', async () => {
    const user = userEvent.setup()
    vi.mocked(api.aiStatus).mockResolvedValue({
      enabled: true,
      engineMode: 'LIVE',
      provider: 'deepseek',
      model: 'deepseek-chat',
      hourlyLimit: 30,
      remainingQuota: 28,
    })

    render(<AiStatusPopover collapsed={false} />)
    const trigger = screen.getByRole('button', { name: '查看 AI 引擎状态与配额' })
    expect(api.aiStatus).not.toHaveBeenCalled()
    expect(trigger.className).not.toContain('has-tooltip')

    await user.click(trigger)
    await waitFor(() => expect(api.aiStatus).toHaveBeenCalledTimes(1))
    expect(await screen.findByText('28 / 30')).toBeVisible()
  })
})

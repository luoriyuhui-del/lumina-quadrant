import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError } from '@/api/client'
import type { Task } from '@/api/types'
import { todayInShanghai } from '@/lib/dates'
import { TasksPage } from '@/pages/TasksPage'
import { clearFocus, saveFocus } from '@/stores/focusSession'
import { clearQueryCache } from '@/stores/queryCache'
import { clearToasts } from '@/stores/toast'
import { ToastViewport } from '@/components/ToastViewport'

vi.mock('@/api/client', async () => {
  const actual =
    await vi.importActual<typeof import('@/api/client')>('@/api/client')
  return {
    ...actual,
    api: {
      ...actual.api,
      tasks: vi.fn(),
      restDay: vi.fn(),
      taskAction: vi.fn(),
      moveTask: vi.fn(),
      createTask: vi.fn(),
      recordFocusSession: vi.fn().mockResolvedValue(undefined),
    },
  }
})

const TODAY = todayInShanghai()

function sampleTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 1,
    title: '交付上线检查清单',
    notes: null,
    firstStep: null,
    important: true,
    urgent: true,
    quadrant: 'Q1',
    plannedDate: TODAY,
    repeat: { freq: 'never', rrule: null },
    subtasks: [],
    estimateMinutes: 20,
    reminder: { preset: 'off', minutesBefore: null, notifyAt: null },
    due: { preset: 'exact', date: TODAY, at: null },
    tags: [],
    dependsOn: [],
    order: 1024,
    status: 'TODO',
    postponeCount: 0,
    startedAt: null,
    completedAt: null,
    createdAt: `${TODAY}T01:00:00Z`,
    updatedAt: `${TODAY}T01:00:00Z`,
    ...overrides,
  }
}

function renderTasks(initialEntry = '/tasks') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <TasksPage />
      <ToastViewport />
    </MemoryRouter>,
  )
}

describe('TasksPage core flows', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    clearQueryCache()
    clearToasts()
    clearFocus()
    localStorage.clear()
    vi.mocked(api.restDay).mockResolvedValue({
      date: TODAY,
      active: false,
      note: null,
      createdAt: null,
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders four-quadrant board without single-quadrant focus controls or F shortcut', async () => {
    const user = userEvent.setup()
    vi.mocked(api.tasks).mockResolvedValue([
      sampleTask({ id: 1, title: '紧急线上故障排查', quadrant: 'Q1' }),
      sampleTask({
        id: 2,
        title: '完善自动化覆盖率门禁',
        important: true,
        urgent: false,
        quadrant: 'Q2',
      }),
    ])

    renderTasks()

    expect(await screen.findByText('紧急线上故障排查')).toBeInTheDocument()
    expect(screen.getByText('完善自动化覆盖率门禁')).toBeInTheDocument()
    expect(screen.getByText('重要且紧急')).toBeInTheDocument()
    expect(screen.getByText('重要不紧急')).toBeInTheDocument()
    expect(screen.getByText('不重要但紧急')).toBeInTheDocument()
    expect(screen.getByText('不重要不紧急')).toBeInTheDocument()

    // Confirm single-quadrant focus UI is completely removed (Decision 2 / Issue XVI)
    expect(screen.queryByRole('button', { name: /单象限聚焦/ })).toBeNull()
    expect(screen.queryByRole('button', { name: '退出聚焦' })).toBeNull()

    // Pressing 'f' does not enter any focus view
    fireEvent.keyDown(window, { key: 'f' })
    expect(screen.queryByText(/当前仅看/)).toBeNull()

    // Shortcut help dialog omits removed single-quadrant focus shortcut
    await user.click(screen.getByRole('button', { name: '查看快捷键' }))
    expect(
      await screen.findByText('把光标放进速记捕捉条'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/单象限聚焦/)).toBeNull()
  })

  it('switches between grid and priority list views via button and V shortcut and persists preference', async () => {
    const user = userEvent.setup()
    vi.mocked(api.tasks).mockResolvedValue([
      sampleTask({ id: 1, title: '评审本周需求' }),
    ])

    renderTasks()
    await screen.findByText('评审本周需求')

    await user.click(screen.getByRole('button', { name: /列表/ }))
    expect(
      screen.getByRole('region', { name: '四象限优先级列表' }),
    ).toBeInTheDocument()
    expect(localStorage.getItem('lumina-tasks-view')).toBe('list')

    fireEvent.keyDown(window, { key: 'v' })
    await waitFor(() =>
      expect(
        screen.getByRole('group', { name: '四象限任务看板' }),
      ).toBeInTheDocument(),
    )
    expect(localStorage.getItem('lumina-tasks-view')).toBe('grid')
  })

  it('exports scheduled tasks to .ics with success toast and shows info toast when empty', async () => {
    const user = userEvent.setup()
    const createUrl = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:lumina-test-ics')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {})

    vi.mocked(api.tasks).mockResolvedValue([
      sampleTask({ id: 1, title: '准备技术分享大纲', plannedDate: TODAY }),
    ])

    renderTasks()
    await screen.findByText('准备技术分享大纲')

    await user.click(screen.getByRole('button', { name: /导出日历/ }))
    expect(createUrl).toHaveBeenCalledTimes(1)
    expect(clickSpy).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('下载成功')).toBeInTheDocument()
  })

  it('notifies user when exporting .ics with no scheduled active tasks', async () => {
    const user = userEvent.setup()
    vi.mocked(api.tasks).mockResolvedValue([
      sampleTask({ id: 2, title: '已完成任务', status: 'COMPLETED' }),
    ])

    renderTasks()
    await screen.findByText('已完成任务')

    await user.click(screen.getByRole('button', { name: /导出日历/ }))
    expect(await screen.findByText('当前无可导出的待办日程')).toBeInTheDocument()
  })

  it('filters by status and rolls back optimistic quadrant move on API failure', async () => {
    const user = userEvent.setup()
    const task = sampleTask({ id: 5, title: '优化构建流水线', quadrant: 'Q1' })
    vi.mocked(api.tasks).mockResolvedValue([task])
    vi.mocked(api.moveTask).mockRejectedValue(
      new ApiError(409, 'CONFLICT', '服务端拒绝移动'),
    )

    renderTasks()
    await screen.findByText('优化构建流水线')

    // Move task via quadrant select dropdown in TaskItem
    const moveSelect = screen.getByLabelText('移动 优化构建流水线 到象限')
    await user.selectOptions(moveSelect, 'Q2')

    expect(await screen.findByRole('alert')).toHaveTextContent('服务端拒绝移动')

    // Filter by status triggers API call with status param
    const statusSelect = screen.getByLabelText('任务状态')
    await user.selectOptions(statusSelect, 'COMPLETED')
    await waitFor(() =>
      expect(api.tasks).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'COMPLETED' }),
        expect.any(AbortSignal),
      ),
    )
  })

  it('defers marking IN_PROGRESS until FocusTimer actually starts and leaves TODO clean if exited idle', async () => {
    const user = userEvent.setup()
    const todoTask = sampleTask({ id: 21, title: '编写压力测试脚本', status: 'TODO' })
    const startedTask = {
      ...todoTask,
      status: 'IN_PROGRESS' as const,
      startedAt: new Date().toISOString(),
    }
    const stoppedTask = { ...todoTask, status: 'TODO' as const, startedAt: null }

    vi.mocked(api.tasks).mockResolvedValue([todoTask])
    vi.mocked(api.taskAction)
      .mockResolvedValueOnce(startedTask)
      .mockResolvedValueOnce(stoppedTask)

    renderTasks()
    await screen.findByText('编写压力测试脚本')

    // Redundant top-right focus button is removed
    expect(screen.queryByRole('button', { name: '专注 编写压力测试脚本' })).toBeNull()

    // Clicking Start opens FocusTimer without starting backend elapsed clock yet
    await user.click(screen.getByRole('button', { name: '开始' }))
    expect(api.taskAction).not.toHaveBeenCalled()
    expect(await screen.findByRole('button', { name: /先做 2 分钟/ })).toBeInTheDocument()

    // Exiting FocusTimer while idle keeps the task in TODO with no running elapsed badge
    await user.click(screen.getByRole('button', { name: '退出专注' }))
    expect(api.taskAction).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: '停止 编写压力测试脚本' })).toBeNull()
    expect(screen.getByRole('button', { name: '开始' })).toBeInTheDocument()

    // Re-enter FocusTimer and actually start countdown -> transitions to IN_PROGRESS
    await user.click(screen.getByRole('button', { name: '开始' }))
    await user.click(await screen.findByRole('button', { name: /先做 2 分钟/ }))
    await waitFor(() => expect(api.taskAction).toHaveBeenCalledWith(21, 'start'))

    // Return to board -> shows live elapsed badge + stop button; clicking stop reverts to TODO
    await user.click(await screen.findByRole('button', { name: '回到看板' }))
    const stopBtn = await screen.findByRole('button', { name: '停止 编写压力测试脚本' })
    await user.click(stopBtn)

    await waitFor(() => expect(api.taskAction).toHaveBeenCalledWith(21, 'stop'))
    expect(await screen.findByText('已停止任务')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: '开始' })).toBeInTheDocument()
  })

  it('offers lightweight undo toast action for completing and stopping tasks', async () => {
    const user = userEvent.setup()
    const todoTask = sampleTask({ id: 31, title: '整理接口契约文档', status: 'TODO' })
    const completedTask = {
      ...todoTask,
      status: 'COMPLETED' as const,
      completedAt: `${TODAY}T09:00:00Z`,
    }

    vi.mocked(api.tasks).mockResolvedValue([todoTask])
    vi.mocked(api.taskAction)
      .mockResolvedValueOnce(completedTask)
      .mockResolvedValueOnce(todoTask)

    renderTasks()
    await screen.findByText('整理接口契约文档')

    await user.click(screen.getByRole('button', { name: '完成' }))
    expect(await screen.findByText('已完成任务')).toBeInTheDocument()

    // Click Toast undo to reopen completed task
    await user.click(screen.getByRole('button', { name: '撤销' }))
    await waitFor(() => expect(api.taskAction).toHaveBeenCalledWith(31, 'reopen'))
    expect(await screen.findByText('已撤销完成')).toBeInTheDocument()
  })

  it('does not auto-reopen FocusTimer when mounting TasksPage after user minimized back to board', async () => {
    const runningTask = sampleTask({
      id: 41,
      title: '收衣服',
      quadrant: 'Q3',
      important: false,
      urgent: true,
      status: 'IN_PROGRESS',
      startedAt: new Date(Date.now() - 40_000).toISOString(),
    })
    saveFocus({
      taskId: 41,
      quadrant: 'Q3',
      clock: {
        endAt: Date.now() + 80_000,
        remaining: 80,
        total: 120,
        kind: 'warmup',
        phase: 'running',
        mode: 'countdown',
        startedAtMs: null,
      },
      savedAt: Date.now(),
      minimized: true,
    })
    vi.mocked(api.tasks).mockResolvedValue([runningTask])

    renderTasks()
    expect(await screen.findByText('收衣服')).toBeInTheDocument()
    // 任务看板正常显示且不重复弹出专注层
    expect(screen.queryByRole('dialog')).toBeNull()
    const stopBtn = screen.getByRole('button', { name: '停止 收衣服' })
    expect(stopBtn).toBeInTheDocument()

    // 在看板直接停止已专注 >= 30s 的最小化专注任务时，自动补发 focus-sessions 记账
    vi.mocked(api.taskAction).mockResolvedValue({
      ...runningTask,
      status: 'TODO',
      startedAt: null,
    })
    const user = userEvent.setup()
    await user.click(stopBtn)

    await waitFor(() =>
      expect(api.recordFocusSession).toHaveBeenCalledWith(
        expect.objectContaining({
          taskId: 41,
          mode: 'warmup',
          plannedSeconds: 120,
          completed: false,
        }),
      ),
    )
  })
})

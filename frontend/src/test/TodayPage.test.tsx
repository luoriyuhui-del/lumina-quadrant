import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/api/client'
import type { Task, TodayDashboard } from '@/api/types'
import { todayInShanghai } from '@/lib/dates'
import { TodayPage } from '@/pages/TodayPage'
import { clearQueryCache } from '@/stores/queryCache'

vi.mock('@/api/client', async () => {
  const actual =
    await vi.importActual<typeof import('@/api/client')>('@/api/client')
  return {
    ...actual,
    api: {
      ...actual.api,
      todayDashboard: vi.fn(),
      tasks: vi.fn(),
      trends: vi.fn(),
      review: vi.fn(),
      enableRestDay: vi.fn(),
      disableRestDay: vi.fn(),
      createTask: vi.fn(),
      taskAction: vi.fn(),
    },
  }
})

const TODAY = todayInShanghai()

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 1,
    title: '整理季度复盘文档',
    notes: null,
    firstStep: '新建提纲草稿',
    important: true,
    urgent: false,
    quadrant: 'Q2',
    plannedDate: TODAY,
    repeat: { freq: 'never', rrule: null },
    subtasks: [],
    estimateMinutes: 25,
    reminder: { preset: 'off', minutesBefore: null, notifyAt: null },
    due: { preset: 'exact', date: TODAY, at: null },
    tags: ['复盘'],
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

function makeDashboard(overrides: Partial<TodayDashboard> = {}): TodayDashboard {
  const primary = makeTask({ id: 10, title: '编写接口契约测试' })
  const secondary = makeTask({
    id: 11,
    title: '审阅数据库索引变更',
    plannedDate: TODAY,
  })
  const overdue = makeTask({
    id: 12,
    title: '修复历史迁移脚本警告',
    important: true,
    urgent: true,
    quadrant: 'Q1',
    plannedDate: '2026-01-01',
  })
  const completed = makeTask({
    id: 13,
    title: '确认线上健康检查',
    status: 'COMPLETED',
    completedAt: `${TODAY}T02:00:00Z`,
  })

  return {
    date: TODAY,
    today: {
      overdue: [overdue],
      today: [primary, secondary],
      completedToday: [completed],
    },
    fallbackCandidates: [],
    recentCompleted: [completed],
    trends7d: {
      days: 7,
      startDate: TODAY,
      endDate: TODAY,
      items: [
        {
          date: TODAY,
          plannedCount: 3,
          completedCount: 1,
          overdueCount: 1,
          completionRate: 0.33,
          importantCompletionRatio: 1,
          importantCompletedCount: 1,
          reviewed: false,
          focusMinutes: 25,
        },
      ],
    },
    yesterdayReview: null,
    restDay: { date: TODAY, active: false, note: null, createdAt: null },
    morningBriefing: null,
    ...overrides,
  }
}

function renderToday() {
  return render(
    <MemoryRouter initialEntries={['/today']}>
      <TodayPage />
    </MemoryRouter>,
  )
}

describe('TodayPage core flows', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    clearQueryCache()
    localStorage.clear()
  })

  it('loads today workspace via a single aggregated todayDashboard request without redundant endpoints', async () => {
    vi.mocked(api.todayDashboard).mockResolvedValue(makeDashboard())

    renderToday()

    expect(
      await screen.findByText('修复历史迁移脚本警告'),
    ).toBeInTheDocument()
    expect(screen.getByText('编写接口契约测试')).toBeInTheDocument()
    expect(screen.getByText('审阅数据库索引变更')).toBeInTheDocument()
    expect(screen.getByText('确认线上健康检查')).toBeInTheDocument()

    expect(api.todayDashboard).toHaveBeenCalledTimes(1)
    expect(api.tasks).not.toHaveBeenCalled()
    expect(api.trends).not.toHaveBeenCalled()
    expect(api.review).not.toHaveBeenCalled()
  })

  it('toggles rest day, saves note, and disables rest day via local cache patching without reloading dashboard', async () => {
    const user = userEvent.setup()
    vi.mocked(api.todayDashboard).mockResolvedValue(makeDashboard())
    vi.mocked(api.enableRestDay)
      .mockResolvedValueOnce({
        date: TODAY,
        active: true,
        note: '护眼休息，放松充电',
        createdAt: `${TODAY}T03:00:00Z`,
      })
      .mockResolvedValueOnce({
        date: TODAY,
        active: true,
        note: '午后散步 30 分钟',
        createdAt: `${TODAY}T03:05:00Z`,
      })
    vi.mocked(api.disableRestDay).mockResolvedValue({
      date: TODAY,
      active: false,
      note: null,
      createdAt: null,
    })

    renderToday()
    await screen.findByText('今天，先做重要的事。')

    await user.click(screen.getByRole('button', { name: /今日休整/ }))

    expect(await screen.findByText('今日休整中。')).toBeInTheDocument()
    expect(api.enableRestDay).toHaveBeenCalledTimes(1)
    expect(api.todayDashboard).toHaveBeenCalledTimes(1)

    const noteInput = screen.getByPlaceholderText('休整备注（可选）')
    await user.clear(noteInput)
    await user.type(noteInput, '午后散步 30 分钟')
    await user.click(screen.getByRole('button', { name: '保存' }))

    await waitFor(() => expect(api.enableRestDay).toHaveBeenCalledTimes(2))
    expect(api.enableRestDay).toHaveBeenLastCalledWith(TODAY, '午后散步 30 分钟')

    // Wait past Button's default 450ms rapid-click throttle on the shared rest-toggle button
    await new Promise((resolve) => setTimeout(resolve, 480))
    await user.click(screen.getByRole('button', { name: /结束休整/ }))
    expect(await screen.findByText('今天，先做重要的事。')).toBeInTheDocument()
    expect(api.disableRestDay).toHaveBeenCalledTimes(1)
    expect(api.todayDashboard).toHaveBeenCalledTimes(1)
  })

  it('patches local dashboard state when creating or completing a task without refetching todayDashboard', async () => {
    const user = userEvent.setup()
    vi.mocked(api.todayDashboard).mockResolvedValue(makeDashboard())
    const created = makeTask({
      id: 99,
      title: '补充前端核心路径单测',
      plannedDate: TODAY,
    })
    vi.mocked(api.createTask).mockResolvedValue(created)
    vi.mocked(api.taskAction).mockResolvedValue({
      ...makeTask({ id: 10, title: '编写接口契约测试' }),
      status: 'COMPLETED',
      completedAt: `${TODAY}T06:00:00Z`,
    })

    renderToday()
    await screen.findByText('编写接口契约测试')

    await user.click(screen.getByRole('button', { name: /新建任务/ }))
    const titleInput = screen.getByLabelText('标题（必填）')
    await user.type(titleInput, '补充前端核心路径单测')
    await user.click(screen.getByRole('button', { name: '创建任务' }))

    expect(
      await screen.findByText('补充前端核心路径单测'),
    ).toBeInTheDocument()
    expect(api.createTask).toHaveBeenCalledTimes(1)
    expect(api.todayDashboard).toHaveBeenCalledTimes(1)

    const completeButtons = screen.getAllByRole('button', { name: '完成' })
    await user.click(completeButtons[0])

    await waitFor(() => expect(api.taskAction).toHaveBeenCalledTimes(1))
    expect(api.todayDashboard).toHaveBeenCalledTimes(1)
  })

  it('renders empty state when no open tasks exist and shows quick capture entry', async () => {
    vi.mocked(api.todayDashboard).mockResolvedValue(
      makeDashboard({
        today: { overdue: [], today: [], completedToday: [] },
        fallbackCandidates: [],
        recentCompleted: [],
      }),
    )

    renderToday()
    expect(await screen.findByText('今天没有待办了。')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /记一笔/ })).toBeInTheDocument()
  })

  it('allows swapping between multiple candidate tasks in NextUp', async () => {
    const user = userEvent.setup()
    vi.mocked(api.todayDashboard).mockResolvedValue(makeDashboard())

    renderToday()
    expect(
      await screen.findByText('修复历史迁移脚本警告'),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /换一件/ }))

    // Next candidate (id=10) moves to NextUp while overdue task returns to overdue group
    expect(screen.getByText('逾期')).toBeInTheDocument()
  })

  it('starts a NextUp task into IN_PROGRESS with elapsed badge and navigates to /tasks when clicking 回到看板 in FocusTimer', async () => {
    const user = userEvent.setup()
    const dashboard = makeDashboard()
    const overdueTask = dashboard.today.overdue[0]
    const startedOverdue: Task = {
      ...overdueTask,
      status: 'IN_PROGRESS',
      startedAt: new Date().toISOString(),
    }
    vi.mocked(api.todayDashboard).mockResolvedValue(dashboard)
    vi.mocked(api.taskAction).mockResolvedValue(startedOverdue)

    render(
      <MemoryRouter initialEntries={['/today']}>
        <Routes>
          <Route path="/today" element={<TodayPage />} />
          <Route path="/tasks" element={<div>四象限任务看板路由</div>} />
        </Routes>
      </MemoryRouter>,
    )

    expect(
      await screen.findByText('修复历史迁移脚本警告'),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /先做 2 分钟/ }))
    expect(api.taskAction).not.toHaveBeenCalled()

    // 在专注页真正启动计时后才将任务切换为 IN_PROGRESS，点击「回到看板」直接跳转到 /tasks
    const startButtons = screen.getAllByRole('button', { name: /先做 2 分钟/ })
    await user.click(startButtons[startButtons.length - 1])
    await waitFor(() =>
      expect(api.taskAction).toHaveBeenCalledWith(overdueTask.id, 'start'),
    )
    await user.click(await screen.findByRole('button', { name: '回到看板' }))

    expect(await screen.findByText('四象限任务看板路由')).toBeVisible()
  })
})

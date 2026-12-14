import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ReviewPage } from '../pages/ReviewPage'
import { api } from '../api/client'
import type { Review, WeeklyReview } from '../api/types'
import { clearQueryCache } from '@/stores/queryCache'
import { clearToasts } from '@/stores/toast'
import { ToastViewport } from '../components/ToastViewport'

vi.mock('../api/client', () => ({
  api: {
    review: vi.fn(),
    saveReview: vi.fn(),
    weeklyReview: vi.fn(),
    saveWeeklyReview: vi.fn(),
    streamDailyReview: vi.fn(),
    streamWeeklyReview: vi.fn(),
    createTask: vi.fn(),
  },
}))

const review: Review = {
  date: '2026-10-27',
  exists: false,
  wentWell: null,
  obstacles: null,
  tomorrowImprovement: null,
  createdAt: null,
  updatedAt: null,
  statistics: {
    plannedCount: 0,
    completedCount: 0,
    completionRate: null,
    importantCompletedCount: 0,
    overdueCount: 0,
    focusMinutes: 25,
  },
}

const weekly: WeeklyReview = {
  weekStart: '2026-10-26',
  weekEnd: '2026-11-01',
  exists: false,
  highlights: null,
  blockers: null,
  nextWeekFocus: null,
  createdAt: null,
  updatedAt: null,
  statistics: {
    plannedCount: 5,
    completedCount: 4,
    completionRate: 0.8,
    quadrantBreakdown: { Q1: 1, Q2: 2, Q3: 1, Q4: 0 },
    totalFocusMinutes: 90,
    reviewedDays: 3,
  },
}

describe('ReviewPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    clearQueryCache()
    clearToasts()
  })

  it('keeps the saved confirmation after synchronizing the server response', async () => {
    vi.mocked(api.review).mockResolvedValue(review)
    vi.mocked(api.weeklyReview).mockResolvedValue(weekly)
    vi.mocked(api.saveReview).mockResolvedValue({
      ...review,
      exists: true,
      wentWell: '完成核心流程',
      createdAt: '2026-10-27T08:00:00Z',
      updatedAt: '2026-10-27T08:00:00Z',
    })
    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/review?date=2026-10-27']}>
        <ReviewPage />
      </MemoryRouter>,
    )

    await user.type(await screen.findByLabelText('做得好'), '完成核心流程')
    await user.click(screen.getByRole('button', { name: '保存复盘' }))

    expect(await screen.findByText('复盘已保存。')).toBeVisible()
    expect(screen.queryByText('有未保存的修改。')).not.toBeInTheDocument()
  })

  it('streams AI review draft and safely fills the form on user confirmation', async () => {
    vi.mocked(api.review).mockResolvedValue(review)
    vi.mocked(api.weeklyReview).mockResolvedValue(weekly)
    vi.mocked(api.streamDailyReview).mockImplementation(
      async (_date, callbacks) => {
        callbacks.onMeta?.({
          engineMode: 'DEMO_FALLBACK',
          model: 'lumina-demo-heuristic-v1',
          period: '2026-10-27',
        })
        callbacks.onDelta?.('wentWell', '专注完成了 25 分钟核心任务。')
        callbacks.onDone?.({
          mode: 'daily',
          periodLabel: '2026-10-27',
          sections: {
            wentWell: '专注完成了 25 分钟核心任务。',
            obstacles: '下午有少量干扰。',
            tomorrowImprovement: '上午锁定专注块。',
          },
          suggestedTasks: [],
          engineMode: 'DEMO_FALLBACK',
          model: 'lumina-demo-heuristic-v1',
        })
      },
    )

    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/review?date=2026-10-27']}>
        <ReviewPage />
      </MemoryRouter>,
    )

    await user.click(
      await screen.findByRole('button', { name: /AI 生成今日复盘草稿/ }),
    )
    await user.click(
      await screen.findByRole('button', { name: /一键填入复盘表单/ }),
    )

    expect(screen.getByLabelText('做得好')).toHaveValue(
      '专注完成了 25 分钟核心任务。',
    )
  })

  it('does not auto-save while thinking and saves only when user explicitly clicks 保存复盘', async () => {
    vi.mocked(api.saveReview).mockClear()
    vi.mocked(api.review).mockResolvedValue(review)
    vi.mocked(api.weeklyReview).mockResolvedValue(weekly)
    vi.mocked(api.saveReview).mockResolvedValue({
      ...review,
      exists: true,
      wentWell: '手动保存测试',
      createdAt: '2026-10-27T08:05:00Z',
      updatedAt: '2026-10-27T08:05:00Z',
    })

    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/review?date=2026-10-27']}>
        <ReviewPage />
      </MemoryRouter>,
    )

    await user.type(await screen.findByLabelText('做得好'), '手动保存测试')
    expect(
      screen.getByText('有未保存修改，写完后请点击「保存复盘」。'),
    ).toBeVisible()

    // Pause longer than the former 1200ms debounce window: must NOT fire background PUT
    await new Promise((resolve) => setTimeout(resolve, 1400))
    expect(api.saveReview).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: '保存复盘' }))
    expect(await screen.findByText('复盘已保存。')).toBeVisible()
    expect(api.saveReview).toHaveBeenCalledTimes(1)
    expect(api.saveReview).toHaveBeenCalledWith(
      '2026-10-27',
      expect.objectContaining({ wentWell: '手动保存测试' }),
    )
  })

  it('lazy-loads weekly review only when switching to weekly mode and avoids redundant initial requests', async () => {
    vi.mocked(api.review).mockResolvedValue({
      ...review,
      restDay: {
        date: '2026-10-27',
        active: true,
        note: '护眼休整',
        createdAt: '2026-10-27T01:00:00Z',
      },
    })
    vi.mocked(api.weeklyReview).mockResolvedValue(weekly)

    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/review?date=2026-10-27']}>
        <ReviewPage />
      </MemoryRouter>,
    )

    expect(await screen.findByLabelText('做得好')).toBeVisible()
    // Daily mode only fetches daily review (which embeds restDay), never weekly review
    expect(api.review).toHaveBeenCalledTimes(1)
    expect(api.weeklyReview).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: '每周复盘' }))
    await waitFor(() => expect(api.weeklyReview).toHaveBeenCalledTimes(1))
    expect(await screen.findByLabelText('本周亮点')).toBeVisible()
  })

  it('disables save button and blocks duplicate PUT requests when review is saved and unchanged, then re-enables on edit', async () => {
    vi.mocked(api.review).mockResolvedValue(review)
    vi.mocked(api.weeklyReview).mockResolvedValue(weekly)
    vi.mocked(api.saveReview)
      .mockResolvedValueOnce({
        ...review,
        exists: true,
        wentWell: '初稿复盘',
        createdAt: '2026-10-27T08:00:00Z',
        updatedAt: '2026-10-27T08:00:00Z',
      })
      .mockResolvedValueOnce({
        ...review,
        exists: true,
        wentWell: '初稿复盘补充',
        createdAt: '2026-10-27T08:00:00Z',
        updatedAt: '2026-10-27T08:01:00Z',
      })

    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/review?date=2026-10-27']}>
        <ReviewPage />
      </MemoryRouter>,
    )

    const input = await screen.findByLabelText('做得好')
    await user.type(input, '初稿复盘')
    await user.click(screen.getByRole('button', { name: '保存复盘' }))

    expect(await screen.findByText('复盘已保存。')).toBeVisible()
    expect(api.saveReview).toHaveBeenCalledTimes(1)

    const savedButton = screen.getByRole('button', { name: '已保存' })
    expect(savedButton).toBeDisabled()

    // Wait past MorphButton's 350ms throttle window so we prove the no-change guard itself blocks duplicate PUTs
    await new Promise((resolve) => setTimeout(resolve, 380))
    await user.click(savedButton)
    expect(api.saveReview).toHaveBeenCalledTimes(1)

    // Editing a single character immediately unlocks saving again
    await user.type(input, '补充')
    const saveAgainButton = screen.getByRole('button', { name: '保存复盘' })
    expect(saveAgainButton).toBeEnabled()
    await user.click(saveAgainButton)

    await waitFor(() => expect(api.saveReview).toHaveBeenCalledTimes(2))
    expect(screen.getByRole('button', { name: '已保存' })).toBeDisabled()
  })

  it('shows secondary toast reminder on save success and supports clear-all with confirmation and undo', async () => {
    vi.mocked(api.review).mockResolvedValue({
      ...review,
      exists: true,
      wentWell: '推进了核心任务',
      obstacles: '中途被打断两次',
      tomorrowImprovement: '上午先锁 25 分钟专注',
      createdAt: '2026-10-27T08:00:00Z',
      updatedAt: '2026-10-27T08:00:00Z',
    })
    vi.mocked(api.weeklyReview).mockResolvedValue(weekly)
    vi.mocked(api.saveReview).mockResolvedValue({
      ...review,
      exists: true,
      wentWell: '推进了核心任务并整理记录',
      obstacles: '中途被打断两次',
      tomorrowImprovement: '上午先锁 25 分钟专注',
      createdAt: '2026-10-27T08:00:00Z',
      updatedAt: '2026-10-27T08:02:00Z',
    })

    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/review?date=2026-10-27']}>
        <ReviewPage />
        <ToastViewport />
      </MemoryRouter>,
    )

    const wentWell = await screen.findByLabelText('做得好')
    const obstacles = screen.getByLabelText('问题或阻碍')
    const tomorrow = screen.getByLabelText('明日改进')
    expect(wentWell).toHaveValue('推进了核心任务')

    await user.type(wentWell, '并整理记录')
    await user.click(screen.getByRole('button', { name: '保存复盘' }))
    expect(await screen.findByText('每日复盘保存成功')).toBeVisible()

    // Click one-click clear -> confirm dialog -> clears all 3 fields -> undo restores them
    await user.click(screen.getByRole('button', { name: '清空内容' }))
    expect(await screen.findByText('清空当前复盘内容？')).toBeVisible()
    await user.click(screen.getByRole('button', { name: '确认清空' }))

    expect(wentWell).toHaveValue('')
    expect(obstacles).toHaveValue('')
    expect(tomorrow).toHaveValue('')
    expect(screen.getByRole('button', { name: '清空内容' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '保存复盘' })).toBeEnabled()
    expect(await screen.findByText('已清空当前复盘内容')).toBeVisible()

    await user.click(screen.getByRole('button', { name: '撤销' }))
    expect(wentWell).toHaveValue('推进了核心任务并整理记录')
    expect(obstacles).toHaveValue('中途被打断两次')
    expect(tomorrow).toHaveValue('上午先锁 25 分钟专注')
  })

  it('uses ConfirmDialog modal instead of native window.confirm when leaving or switching with unsaved changes', async () => {
    vi.mocked(api.review).mockResolvedValue(review)
    vi.mocked(api.weeklyReview).mockResolvedValue(weekly)
    const confirmSpy = vi.spyOn(window, 'confirm')

    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/review?date=2026-10-27']}>
        <Link to="/tasks">前往任务看板</Link>
        <Routes>
          <Route path="/review" element={<ReviewPage />} />
          <Route path="/tasks" element={<div>任务看板目标页</div>} />
        </Routes>
      </MemoryRouter>,
    )

    const input = await screen.findByLabelText('做得好')
    await user.type(input, '未保存的内容')

    // Click navigation link -> opens custom ConfirmDialog modal, never native window.confirm
    await user.click(screen.getByRole('link', { name: '前往任务看板' }))
    expect(confirmSpy).not.toHaveBeenCalled()
    expect(await screen.findByText('复盘尚未保存，确定离开吗？')).toBeVisible()

    // Cancel keeps user on review page with typed content intact
    await user.click(screen.getByRole('button', { name: '留在此页' }))
    expect(screen.queryByText('任务看板目标页')).not.toBeInTheDocument()
    expect(input).toHaveValue('未保存的内容')

    // Confirm navigates cleanly to target route
    await user.click(screen.getByRole('link', { name: '前往任务看板' }))
    await user.click(await screen.findByRole('button', { name: '放弃并离开' }))
    expect(await screen.findByText('任务看板目标页')).toBeVisible()
    expect(confirmSpy).not.toHaveBeenCalled()
    confirmSpy.mockRestore()
  })

  it('supports Save & Leave in the 3-button modal and keeps user on page if save fails', async () => {
    vi.mocked(api.review).mockResolvedValue(review)
    vi.mocked(api.weeklyReview).mockResolvedValue(weekly)
    vi.mocked(api.saveReview)
      .mockRejectedValueOnce(new Error('网络波动，请稍后重试'))
      .mockResolvedValueOnce({
        ...review,
        exists: true,
        wentWell: '离开前顺手保存',
        createdAt: '2026-10-27T08:00:00Z',
        updatedAt: '2026-10-27T08:00:00Z',
      })

    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/review?date=2026-10-27']}>
        <Link to="/tasks">前往任务看板</Link>
        <ToastViewport />
        <Routes>
          <Route path="/review" element={<ReviewPage />} />
          <Route path="/tasks" element={<div>任务看板目标页</div>} />
        </Routes>
      </MemoryRouter>,
    )

    const input = await screen.findByLabelText('做得好')
    await user.type(input, '离开前顺手保存')

    // First attempt fails -> stays on review page with data intact and error shown
    await user.click(screen.getByRole('link', { name: '前往任务看板' }))
    await user.click(await screen.findByRole('button', { name: '保存并离开' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '网络波动，请稍后重试',
    )
    expect(screen.queryByText('任务看板目标页')).not.toBeInTheDocument()
    expect(input).toHaveValue('离开前顺手保存')

    // Second attempt succeeds -> saves, pops success toast, and navigates cleanly
    await user.click(screen.getByRole('link', { name: '前往任务看板' }))
    await user.click(await screen.findByRole('button', { name: '保存并离开' }))
    expect(await screen.findByText('任务看板目标页')).toBeVisible()
    expect(await screen.findByText('每日复盘保存成功')).toBeVisible()
    expect(api.saveReview).toHaveBeenCalledTimes(2)
  })
})

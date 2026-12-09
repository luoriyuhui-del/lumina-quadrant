import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ReviewPage } from '../pages/ReviewPage'
import { api } from '../api/client'
import type { Review, WeeklyReview } from '../api/types'
import { clearQueryCache } from '@/stores/queryCache'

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

  it('auto-saves review content after user pauses typing (debounce)', async () => {
    vi.mocked(api.saveReview).mockClear()
    vi.mocked(api.review).mockResolvedValue(review)
    vi.mocked(api.weeklyReview).mockResolvedValue(weekly)
    vi.mocked(api.saveReview).mockResolvedValue({
      ...review,
      exists: true,
      wentWell: '停笔自动保存测试',
      createdAt: '2026-10-27T08:05:00Z',
      updatedAt: '2026-10-27T08:05:00Z',
    })

    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/review?date=2026-10-27']}>
        <ReviewPage />
      </MemoryRouter>,
    )

    await user.type(await screen.findByLabelText('做得好'), '停笔自动保存测试')
    expect(api.saveReview).not.toHaveBeenCalled()

    expect(
      await screen.findByText(/已于 .+ 自动保存。/, {}, { timeout: 3000 }),
    ).toBeVisible()
    expect(api.saveReview).toHaveBeenCalledTimes(1)
    expect(api.saveReview).toHaveBeenCalledWith(
      '2026-10-27',
      expect.objectContaining({ wentWell: '停笔自动保存测试' }),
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
})

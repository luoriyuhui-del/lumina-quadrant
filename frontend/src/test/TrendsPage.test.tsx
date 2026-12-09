import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearQueryCache } from '@/stores/queryCache'
import { TrendsPage } from '../pages/TrendsPage'
import { api } from '../api/client'
import type { Heatmap, Trends } from '../api/types'

vi.mock('../api/client', () => ({
  api: { trends: vi.fn(), heatmap: vi.fn() },
}))

const trend: Trends = {
  days: 7,
  startDate: '2026-10-21',
  endDate: '2026-10-27',
  totalFocusMinutes: 65,
  quadrantBreakdown: { Q1: 1, Q2: 1, Q3: 0, Q4: 0 },
  items: Array.from({ length: 7 }, (_, index) => ({
    date: `2026-10-${21 + index}`,
    plannedCount: 0,
    completedCount: index === 6 ? 2 : 0,
    completionRate: null,
    importantCompletedCount: 0,
    importantCompletionRatio: null,
    overdueCount: 0,
    focusMinutes: index === 6 ? 65 : 0,
    reviewed: index === 6,
  })),
}

const heatmap: Heatmap = {
  days: 365,
  startDate: '2025-10-28',
  endDate: '2026-10-27',
  items: [
    {
      date: '2026-10-27',
      completedCount: 2,
      reviewed: true,
      restDay: false,
    },
  ],
}

describe('TrendsPage', () => {
  beforeEach(() => {
    clearQueryCache()
    vi.clearAllMocks()
    vi.mocked(api.heatmap).mockResolvedValue(heatmap)
  })

  it('renders real values, focus minutes, lightweight heatmap, and null rates without NaN', async () => {
    vi.mocked(api.trends).mockResolvedValue(trend)
    render(
      <MemoryRouter>
        <TrendsPage />
      </MemoryRouter>,
    )
    expect(await screen.findByText(/共完成 2 项任务/)).toBeVisible()
    expect(screen.getByText(/累计专注 65 分钟/)).toBeVisible()
    expect(screen.getAllByText('暂无').length).toBeGreaterThan(0)
    expect(screen.queryByText('NaN')).not.toBeInTheDocument()
    expect(api.heatmap).toHaveBeenCalledWith(365, expect.any(AbortSignal))
    expect(api.trends).not.toHaveBeenCalledWith(365, expect.any(AbortSignal))
  })

  it('renders EmptyState when the selected window has zero activity', async () => {
    const emptyTrend: Trends = {
      ...trend,
      totalFocusMinutes: 0,
      quadrantBreakdown: { Q1: 0, Q2: 0, Q3: 0, Q4: 0 },
      items: trend.items.map((item) => ({
        ...item,
        plannedCount: 0,
        completedCount: 0,
        focusMinutes: 0,
        reviewed: false,
      })),
    }
    vi.mocked(api.trends).mockResolvedValue(emptyTrend)
    render(
      <MemoryRouter>
        <TrendsPage />
      </MemoryRouter>,
    )
    expect(
      await screen.findByText('近 7 天还没有完成、专注或复盘记录'),
    ).toBeVisible()
    expect(
      screen.getByRole('button', { name: '前往今日开始第一件事' }),
    ).toBeVisible()
  })

  it('deduplicates Y-axis ticks when all daily completion counts are zero', async () => {
    const emptyTrend: Trends = {
      ...trend,
      totalFocusMinutes: 0,
      quadrantBreakdown: { Q1: 0, Q2: 0, Q3: 0, Q4: 0 },
      items: trend.items.map((item) => ({ ...item, completedCount: 0 })),
    }
    vi.mocked(api.trends).mockResolvedValue(emptyTrend)
    const { container } = render(
      <MemoryRouter>
        <TrendsPage />
      </MemoryRouter>,
    )
    await screen.findByText(/共完成 0 项任务/)
    const completedChart = container.querySelector(
      'svg[aria-labelledby="chart-每日完成数"]',
    )
    const tickLabels = Array.from(
      completedChart?.querySelectorAll('.chart-label') ?? [],
    ).map((node) => node.textContent)
    // Y-axis ticks should be ['0', '1'] without a duplicate '1'
    expect(tickLabels.filter((label) => label === '1')).toHaveLength(1)
  })

  it('requests seven and ninety days from the range control', async () => {
    vi.mocked(api.trends).mockResolvedValue({
      ...trend,
      days: 30,
      items: Array.from({ length: 30 }, (_, index) => ({
        ...trend.items[0],
        date: `2026-10-${String(index + 1).padStart(2, '0')}`,
      })),
    })
    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/trends?days=30']}>
        <TrendsPage />
      </MemoryRouter>,
    )
    await user.click(await screen.findByRole('button', { name: '近 7 天' }))
    expect(api.trends).toHaveBeenCalledWith(7, expect.any(AbortSignal))
    await user.click(screen.getByRole('button', { name: '近 90 天' }))
    expect(api.trends).toHaveBeenCalledWith(90, expect.any(AbortSignal))
  })
})

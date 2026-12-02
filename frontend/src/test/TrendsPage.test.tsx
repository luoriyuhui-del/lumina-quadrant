import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { TrendsPage } from '../pages/TrendsPage'
import { api } from '../api/client'
import type { Trends } from '../api/types'

vi.mock('../api/client', () => ({ api: { trends: vi.fn() } }))

const trend: Trends = {
  days: 7,
  startDate: '2026-10-21',
  endDate: '2026-10-27',
  items: Array.from({ length: 7 }, (_, index) => ({
    date: `2026-10-${21 + index}`,
    plannedCount: 0,
    completedCount: index === 6 ? 2 : 0,
    completionRate: null,
    importantCompletedCount: 0,
    importantCompletionRatio: null,
    overdueCount: 0,
    reviewed: index === 6,
  })),
}

describe('TrendsPage', () => {
  it('renders real values and null rates without NaN', async () => {
    vi.mocked(api.trends).mockResolvedValue(trend)
    render(
      <MemoryRouter>
        <TrendsPage />
      </MemoryRouter>,
    )
    expect(await screen.findByText(/共完成 2 项任务/)).toBeVisible()
    expect(screen.getAllByText('暂无').length).toBeGreaterThan(0)
    expect(screen.queryByText('NaN')).not.toBeInTheDocument()
  })

  it('requests thirty days from the range control', async () => {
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
    expect(api.trends).toHaveBeenCalledWith(7)
  })
})

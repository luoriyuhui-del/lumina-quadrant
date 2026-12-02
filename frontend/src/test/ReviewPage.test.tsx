import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { ReviewPage } from '../pages/ReviewPage'
import { api } from '../api/client'
import type { Review } from '../api/types'

vi.mock('../api/client', () => ({
  api: { review: vi.fn(), saveReview: vi.fn() },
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
  },
}

describe('ReviewPage', () => {
  it('keeps the saved confirmation after synchronizing the server response', async () => {
    vi.mocked(api.review).mockResolvedValue(review)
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
})

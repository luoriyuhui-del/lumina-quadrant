import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Review, Task } from '../api/types'
import {
  buildDailyReviewMarkdown,
  buildObsidianNewUri,
  buildTasksIcs,
} from '../app/exporters'
import { EyeCareNotice } from './EyeCareNotice'
import { TaskElapsedBadge } from './TaskElapsedBadge'

describe('Lumina 2.1 features', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('TaskElapsedBadge ticks live for IN_PROGRESS and shows summary for COMPLETED', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-07T11:05:10+08:00'))

    render(
      <TaskElapsedBadge
        status="IN_PROGRESS"
        startedAt="2026-12-07T11:00:00+08:00"
        completedAt={null}
        mode="live"
      />,
    )
    expect(screen.getByRole('timer')).toHaveTextContent('05:10')

    act(() => {
      vi.advanceTimersByTime(5000)
    })
    expect(screen.getByRole('timer')).toHaveTextContent('05:15')

    render(
      <TaskElapsedBadge
        status="COMPLETED"
        startedAt="2026-12-07T11:00:00+08:00"
        completedAt="2026-12-07T11:18:24+08:00"
        mode="summary"
      />,
    )
    expect(screen.getByText('历时 18 分钟')).toBeVisible()
  })

  it('EyeCareNotice counts down 20s and allows immediate dismissal', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-07T11:10:00+08:00'))

    render(<EyeCareNotice sessionKey="task-1-focus" />)
    expect(screen.getByText(/20-20-20 护眼时刻/)).toBeVisible()
    expect(screen.getByText(/20 秒/)).toBeVisible()

    act(() => {
      vi.advanceTimersByTime(20_500)
    })
    expect(screen.getByText('护眼远眺已完成')).toBeVisible()

    fireEvent.click(screen.getByRole('button', { name: '收起' }))
    expect(screen.queryByText('护眼远眺已完成')).not.toBeInTheDocument()
  })

  it('exporters build valid Obsidian YAML markdown, obsidian URI, and RFC 5545 ICS', () => {
    const review: Review = {
      date: '2026-12-07',
      exists: true,
      wentWell: '完成了 2.1 护眼升级',
      obstacles: '眼压略高',
      tomorrowImprovement: '每 25 分钟远眺一次',
      createdAt: null,
      updatedAt: null,
      statistics: {
        plannedCount: 4,
        completedCount: 3,
        completionRate: 0.75,
        importantCompletedCount: 2,
        overdueCount: 0,
        focusMinutes: 50,
      },
    }
    const md = buildDailyReviewMarkdown(review, {
      restDay: true,
      restNote: '护眼休息',
    })
    expect(md).toContain('rest_day: true')
    expect(md).toContain('focus_minutes: 50')
    expect(md).toContain('完成了 2.1 护眼升级')
    expect(buildObsidianNewUri('2026-12-07', md)).toMatch(/^obsidian:\/\/new\?name=/)

    const task: Task = {
      id: 42,
      title: '架构评审, 复核',
      notes: '准备材料',
      firstStep: '打开大纲文档',
      important: true,
      urgent: false,
      quadrant: 'Q2',
      plannedDate: '2026-12-07',
      repeat: { freq: 'never', rrule: null },
      subtasks: [],
      estimateMinutes: 30,
      reminder: { preset: 'off', minutesBefore: null, notifyAt: null },
      due: { preset: 'today', date: '2026-12-07', at: null },
      tags: ['核心'],
      dependsOn: [],
      order: 1000,
      status: 'TODO',
      startedAt: null,
      completedAt: null,
      createdAt: '2026-12-07T01:00:00Z',
      updatedAt: '2026-12-07T01:00:00Z',
    }
    const ics = buildTasksIcs([task], new Date('2026-12-07T03:00:00Z'))
    expect(ics).toContain('BEGIN:VCALENDAR')
    expect(ics).toContain('DTSTART;VALUE=DATE:20261207')
    expect(ics).toContain('SUMMARY:[Q2] 架构评审\\, 复核')
    expect(ics).toContain('END:VCALENDAR')
  })
})

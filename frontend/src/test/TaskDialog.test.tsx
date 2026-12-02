import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { TaskDialog } from '../components/TaskDialog'
import { api } from '../api/client'

vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/client')>()),
  api: { createTask: vi.fn(), updateTask: vi.fn() },
}))

describe('TaskDialog', () => {
  it('validates a blank title without sending a request', async () => {
    const user = userEvent.setup()
    render(<TaskDialog open task={null} onClose={vi.fn()} onSaved={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: '创建任务' }))
    expect(screen.getByText('请输入任务标题。')).toBeVisible()
    expect(api.createTask).not.toHaveBeenCalled()
  })

  it('trims and submits a new task', async () => {
    const user = userEvent.setup()
    const saved = { id: 1, title: '重要工作' }
    vi.mocked(api.createTask).mockResolvedValue(saved as never)
    const onSaved = vi.fn()
    render(
      <TaskDialog
        open
        task={null}
        defaultDate="2026-10-27"
        onClose={vi.fn()}
        onSaved={onSaved}
      />,
    )
    await user.type(screen.getByLabelText('标题（必填）'), '  重要工作  ')
    await user.click(screen.getByRole('button', { name: '创建任务' }))
    expect(api.createTask).toHaveBeenCalledWith(
      expect.objectContaining({ title: '重要工作', plannedDate: '2026-10-27' }),
    )
    expect(onSaved).toHaveBeenCalledWith(saved)
  })

  it('submits complete task details', async () => {
    const user = userEvent.setup()
    vi.mocked(api.createTask).mockResolvedValue({ id: 2 } as never)
    render(
      <TaskDialog
        open
        task={null}
        defaultQuadrant="Q1"
        tasks={[{ id: 9, title: '前置任务' }] as never}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    )
    await user.type(screen.getByLabelText('标题（必填）'), '完整任务')
    await user.type(screen.getByLabelText('预计耗时（分钟）'), '45')
    await user.selectOptions(screen.getByLabelText('重复'), 'weekly')
    await user.selectOptions(screen.getByLabelText('截止日期'), 'exact')
    await user.type(screen.getByLabelText('精确日期'), '2026-10-29')
    await user.type(screen.getByLabelText('具体时间（可选）'), '12:00')
    await user.selectOptions(screen.getByLabelText('提醒'), '30m')
    await user.click(screen.getByRole('button', { name: '添加子任务' }))
    await user.type(screen.getByLabelText('子任务 1 标题'), '第一步')
    await user.click(screen.getByLabelText('完成子任务 1'))
    await user.type(screen.getByLabelText('标签'), '笔记，模板')
    await user.click(screen.getByLabelText('前置任务'))
    await user.click(screen.getByRole('button', { name: '创建任务' }))

    expect(api.createTask).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '完整任务',
        important: true,
        urgent: true,
        estimateMinutes: 45,
        repeat: { freq: 'weekly', rrule: null },
        due: { preset: 'exact', date: '2026-10-29', at: '12:00' },
        reminder: { preset: '30m', minutesBefore: null, notifyAt: null },
        tags: ['笔记', '模板'],
        dependsOn: [9],
      }),
    )
    expect(vi.mocked(api.createTask).mock.calls[0][0].subtasks).toEqual([
      expect.objectContaining({ title: '第一步', done: true, order: 0 }),
    ])
  })
})

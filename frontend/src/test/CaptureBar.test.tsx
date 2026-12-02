import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { CaptureBar } from '../components/CaptureBar'
import { api } from '../api/client'

vi.mock('../api/client', () => ({
  ApiError: class extends Error {},
  api: {
    createTask: vi.fn(),
    aiCaptureParse: vi.fn(),
    batchCreateTasks: vi.fn(),
  },
}))

describe('CaptureBar AI mode and IME guard', () => {
  it('parses natural language tasks and confirms batch creation', async () => {
    vi.mocked(api.aiCaptureParse).mockResolvedValue({
      engineMode: 'DEMO_FALLBACK',
      model: 'lumina-demo-heuristic-v1',
      disclaimer: '演示引擎建议',
      items: [
        {
          title: '完成评审 PPT',
          quadrant: 'Q1',
          rationale: '明晚截止',
          plannedDate: '2026-12-03',
          estimateMinutes: 45,
          firstStep: '先填好封面和三页目录',
          subtasks: ['画架构图'],
          tags: ['架构'],
        },
      ],
    })
    vi.mocked(api.batchCreateTasks).mockResolvedValue([])

    const onCreated = vi.fn()
    const user = userEvent.setup()
    render(<CaptureBar onCreated={onCreated} />)

    await user.click(screen.getByRole('button', { name: /AI 拆解/ }))
    await user.type(
      screen.getByLabelText('AI 自然语言拆解输入'),
      '明晚前完成评审 PPT',
    )
    await user.click(screen.getByRole('button', { name: '拆解' }))

    expect(await screen.findByDisplayValue('完成评审 PPT')).toBeVisible()
    await user.click(screen.getByRole('button', { name: /确认入格（1 项）/ }))

    expect(api.batchCreateTasks).toHaveBeenCalledTimes(1)
    expect(onCreated).toHaveBeenCalled()
  })

  it('ignores Enter key submission while Chinese IME is composing', () => {
    vi.mocked(api.createTask).mockReset()
    render(<CaptureBar onCreated={vi.fn()} />)
    const input = screen.getByLabelText('快速捕捉任务')
    fireEvent.change(input, { target: { value: '测试输入' } })
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true, keyCode: 229 })
    expect(api.createTask).not.toHaveBeenCalled()
  })
})

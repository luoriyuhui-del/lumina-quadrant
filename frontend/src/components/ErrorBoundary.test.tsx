import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ErrorBoundary } from './ErrorBoundary'

function BrokenView({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) {
    throw new Error('模拟渲染崩溃')
  }
  return <p>视图正常渲染</p>
}

describe('ErrorBoundary', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('catches render errors and recovers when resetKey changes', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const { rerender } = render(
      <ErrorBoundary scope="route" resetKey="/trends">
        <BrokenView shouldThrow />
      </ErrorBoundary>,
    )

    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.getByText('这一页暂时没能顺利展开。')).toBeInTheDocument()
    expect(screen.getByText('模拟渲染崩溃')).toBeInTheDocument()

    rerender(
      <ErrorBoundary scope="route" resetKey="/today">
        <BrokenView shouldThrow={false} />
      </ErrorBoundary>,
    )

    expect(screen.getByText('视图正常渲染')).toBeInTheDocument()
  })

  it('allows manual retry after transient error resolves', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    let fail = true

    function FlakyView() {
      if (fail) throw new Error('偶发异常')
      return <p>重试后恢复正常</p>
    }

    render(
      <ErrorBoundary scope="app">
        <FlakyView />
      </ErrorBoundary>,
    )

    expect(screen.getByText('工作台意外中断了。')).toBeInTheDocument()
    fail = false
    fireEvent.click(screen.getByRole('button', { name: '重试当前视图' }))
    expect(screen.getByText('重试后恢复正常')).toBeInTheDocument()
  })
})

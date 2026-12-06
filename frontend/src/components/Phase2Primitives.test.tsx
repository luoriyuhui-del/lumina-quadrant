import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { RotaryDial } from './RotaryDial'
import { ExpandableCardStack } from './ExpandableCardStack'

describe('Phase 2 primitives: RotaryDial & ExpandableCardStack', () => {
  it('adjusts minutes with keyboard slider controls respecting bounds', () => {
    const onChange = vi.fn()
    render(<RotaryDial value={25} min={2} max={90} onChange={onChange} />)

    const slider = screen.getByRole('slider', { name: '调节专注时长' })
    expect(slider).toHaveAttribute('aria-valuenow', '25')

    fireEvent.keyDown(slider, { key: 'ArrowUp' })
    expect(onChange).toHaveBeenCalledWith(26)

    fireEvent.keyDown(slider, { key: 'PageDown' })
    expect(onChange).toHaveBeenCalledWith(20)

    fireEvent.keyDown(slider, { key: 'Home' })
    expect(onChange).toHaveBeenCalledWith(2)

    fireEvent.keyDown(slider, { key: 'End' })
    expect(onChange).toHaveBeenCalledWith(90)
  })

  it('toggles expandable card stack cleanly between folded and expanded states', () => {
    render(
      <ExpandableCardStack
        title="2 分钟微步骤"
        items={[
          { id: '1', content: <span>打开文档</span> },
          { id: '2', content: <span>写出三行提纲</span> },
          { id: '3', content: <span>保存草稿</span> },
        ]}
      />,
    )

    const toggle = screen.getByRole('button', { name: /2 分钟微步骤/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')

    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('写出三行提纲')).toBeVisible()
  })
})

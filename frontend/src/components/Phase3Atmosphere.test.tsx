import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { MotionProvider } from '../app/MotionContext'
import { setAmbientTone } from '../app/ambient'
import { AmbientGlow } from './AmbientGlow'
import { PerspectiveList } from './PerspectiveList'

describe('Phase 3 Atmosphere & Perspective primitives', () => {
  afterEach(() => {
    setAmbientTone('neutral')
    localStorage.clear()
  })

  it('updates AmbientGlow tone reactively and hides in calm mode', () => {
    const { container, rerender } = render(
      <MotionProvider>
        <AmbientGlow />
      </MotionProvider>,
    )

    const glow = container.querySelector('.ambient-glow')
    expect(glow).toHaveAttribute('data-ambient-tone', 'neutral')

    act(() => {
      setAmbientTone('Q1')
    })
    expect(container.querySelector('.ambient-glow')).toHaveAttribute(
      'data-ambient-tone',
      'Q1',
    )

    localStorage.setItem('lumina-calm-mode', '1')
    rerender(
      <MotionProvider key="calm">
        <AmbientGlow />
      </MotionProvider>,
    )
    expect(container.querySelector('.ambient-glow')).toBeNull()
  })

  it('renders PerspectiveList items cleanly and disables transforms in calm mode', () => {
    localStorage.setItem('lumina-calm-mode', '1')
    const { container } = render(
      <MotionProvider>
        <PerspectiveList>
          <div data-perspective-item="">任务一</div>
          <div data-perspective-item="">任务二</div>
        </PerspectiveList>
      </MotionProvider>,
    )

    expect(screen.getByText('任务一')).toBeVisible()
    expect(screen.getByText('任务二')).toBeVisible()
    expect(container.querySelector('.perspective-list')).toHaveClass('is-calm')
  })
})

import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { MotionProvider } from '../app/MotionContext'
import { useMotionPreference } from '../app/motion-context'
import { MorphButton } from './MorphButton'

function CalmProbe() {
  const { calmMode, toggleCalmMode } = useMotionPreference()
  return (
    <button type="button" onClick={toggleCalmMode}>
      {calmMode ? 'calm-on' : 'calm-off'}
    </button>
  )
}

describe('MotionProvider & MorphButton', () => {
  it('persists calm mode toggle and syncs document data-motion attribute', () => {
    localStorage.removeItem('lumina-calm-mode')
    render(
      <MotionProvider>
        <CalmProbe />
      </MotionProvider>,
    )

    const toggle = screen.getByRole('button', { name: 'calm-off' })
    expect(document.documentElement.dataset.motion).toBe('full')

    fireEvent.click(toggle)
    expect(screen.getByRole('button', { name: 'calm-on' })).toBeInTheDocument()
    expect(document.documentElement.dataset.motion).toBe('calm')
    expect(localStorage.getItem('lumina-calm-mode')).toBe('1')
  })

  it('renders loading and success morph states and blocks clicks while loading', () => {
    const onClick = vi.fn()
    const { rerender } = render(
      <MotionProvider>
        <MorphButton status="loading" loadingLabel="保存中…" onClick={onClick}>
          保存复盘
        </MorphButton>
      </MotionProvider>,
    )

    const loadingBtn = screen.getByRole('button')
    expect(loadingBtn).toBeDisabled()
    expect(loadingBtn).toHaveTextContent('保存中…')
    fireEvent.click(loadingBtn)
    expect(onClick).not.toHaveBeenCalled()

    rerender(
      <MotionProvider>
        <MorphButton status="success" successLabel="已保存" onClick={onClick}>
          保存复盘
        </MorphButton>
      </MotionProvider>,
    )

    const successBtn = screen.getByRole('button')
    expect(successBtn).not.toBeDisabled()
    expect(successBtn).toHaveTextContent('已保存')
  })
})

import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '@/contexts/auth/context'
import { MotionProvider } from '@/contexts/motion'
import { AppShell } from '@/layouts/AppShell'
import type { User } from '@/api/types'

vi.mock('@/services/realtimeSync', () => ({
  startRealtimeSync: vi.fn(() => () => {}),
  stopRealtimeSync: vi.fn(),
  subscribeSyncState: vi.fn((listener: (state: string) => void) => {
    listener('connected')
    return () => {}
  }),
}))

function renderShell(options: { user?: User; route?: string } = {}) {
  const logout = vi.fn().mockResolvedValue(undefined)
  const resetDemo = vi.fn().mockResolvedValue(undefined)
  const user: User = options.user ?? {
    id: 1,
    username: 'zhangsan',
    displayName: '张三',
    demo: false,
    aiEngine: {
      engineMode: 'LIVE',
      model: 'deepseek-chat',
    },
  }

  const view = render(
    <MemoryRouter initialEntries={[options.route ?? '/today']}>
      <MotionProvider>
        <AuthContext.Provider
          value={{
            user,
            loading: false,
            login: vi.fn(),
            register: vi.fn(),
            startDemo: vi.fn(),
            resetDemo,
            logout,
          }}
        >
          <Routes>
            <Route path="/login" element={<div>已返回登录页</div>} />
            <Route element={<AppShell />}>
              <Route path="/today" element={<div>今日工作台内容</div>} />
              <Route path="/tasks" element={<div>四象限内容</div>} />
            </Route>
          </Routes>
        </AuthContext.Provider>
      </MotionProvider>
    </MemoryRouter>,
  )

  return { ...view, logout, resetDemo }
}

describe('AppShell layout & navigation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    delete document.documentElement.dataset.theme
  })

  it('renders dedicated .main-scroll outer container, hides redundant expanded tooltips, and toggles sidebar collapse cleanly', async () => {
    const user = userEvent.setup()
    const { container } = renderShell()

    expect(screen.getByText('今日工作台内容')).toBeInTheDocument()
    expect(screen.getByText(/Lumina Quadrant 2\.3/)).toBeInTheDocument()
    expect(container.querySelector('main.main-scroll')).not.toBeNull()
    expect(container.querySelector('.main-scroll > .main-content')).not.toBeNull()

    // Expanded state: collapse button and nav items should NOT carry redundant data-tooltip (Issue X)
    const toggleBtn = screen.getByRole('button', { name: '收起侧栏' })
    expect(toggleBtn).not.toHaveAttribute('data-tooltip')
    const todayLink = screen.getByRole('link', { name: '今日' })
    expect(todayLink).not.toHaveAttribute('data-tooltip')
    // Expanded footer icon tooltips align to start so they never clip past the left viewport edge
    const calmBtn = screen.getByRole('button', {
      name: '开启静谧模式，减弱装饰动效',
    })
    expect(calmBtn).toHaveAttribute('data-tooltip-pos', 'top')
    expect(calmBtn).toHaveAttribute('data-tooltip-align', 'start')

    // Click to collapse sidebar
    await user.click(toggleBtn)
    expect(localStorage.getItem('lumina-sidebar')).toBe('collapsed')
    const expandBtn = screen.getByRole('button', { name: '展开侧栏' })
    expect(expandBtn).toHaveAttribute('data-tooltip', '展开侧栏（[）')
    expect(todayLink).toHaveAttribute('data-tooltip', '今日')
    // Collapsed footer icon tooltips pop to the right like nav icons
    expect(calmBtn).toHaveAttribute('data-tooltip-pos', 'right')
    expect(calmBtn).not.toHaveAttribute('data-tooltip-align')

    // Keyboard shortcut '[' toggles back to expanded
    fireEvent.keyDown(window, { key: '[' })
    await waitFor(() =>
      expect(localStorage.getItem('lumina-sidebar')).toBe('expanded'),
    )
    expect(
      screen.getByRole('button', { name: '收起侧栏' }),
    ).not.toHaveAttribute('data-tooltip')
  })

  it('switches theme, toggles calm mode, shows demo banner for demo users, and signs out to /login', async () => {
    const user = userEvent.setup()
    const { logout } = renderShell({
      user: {
        id: 2,
        username: 'demo_user',
        displayName: '体验官',
        demo: true,
      },
    })

    expect(screen.getByText('演示空间')).toBeInTheDocument()

    // Switch dark -> light theme
    expect(document.documentElement.dataset.theme).toBe('dark')
    await user.click(screen.getByRole('button', { name: '切换到纸本主题' }))
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(localStorage.getItem('lumina-theme')).toBe('light')

    // Toggle calm mode
    const calmBtn = screen.getByRole('button', {
      name: '开启静谧模式，减弱装饰动效',
    })
    await user.click(calmBtn)
    expect(calmBtn).toHaveAttribute('aria-pressed', 'true')

    // Sign out redirects to /login
    await user.click(screen.getByRole('button', { name: '退出登录' }))
    expect(await screen.findByText('已返回登录页')).toBeInTheDocument()
    expect(logout).toHaveBeenCalledTimes(1)
  })
})

import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError } from '@/api/client'
import type { User } from '@/api/types'
import { AuthProvider, useAuth } from '@/contexts/auth'
import { MotionProvider } from '@/contexts/motion'
import { ProtectedRoute } from '@/layouts/ProtectedRoute'
import { LoginPage } from '@/pages/LoginPage'
import { broadcastAuthEvent } from '@/services/authSync'
import { getQueryCache, setQueryCache } from '@/stores/queryCache'

vi.mock('@/api/client', async () => {
  const actual =
    await vi.importActual<typeof import('@/api/client')>('@/api/client')
  return {
    ...actual,
    api: {
      ...actual.api,
      me: vi.fn(),
      login: vi.fn(),
      register: vi.fn(),
      startDemo: vi.fn(),
      resetDemo: vi.fn(),
      logout: vi.fn(),
    },
  }
})

vi.mock('@/services/authSync', () => ({
  broadcastAuthEvent: vi.fn(),
  subscribeAuthEvents: vi.fn(() => () => {}),
}))

const sampleUser: User = {
  id: 7,
  username: 'alice',
  displayName: '爱丽丝',
  demo: false,
}

function SessionProbe() {
  const { user, logout } = useAuth()
  return (
    <div>
      <span data-testid="current-user">{user?.displayName ?? 'guest'}</span>
      <button type="button" onClick={() => void logout()}>
        触发登出
      </button>
    </div>
  )
}

function renderAuthApp(initialEntry = '/today') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <MotionProvider>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route element={<ProtectedRoute />}>
              <Route path="/today" element={<SessionProbe />} />
              <Route path="/tasks" element={<div>任务页受保护内容</div>} />
            </Route>
          </Routes>
        </AuthProvider>
      </MotionProvider>
    </MemoryRouter>,
  )
}

describe('AuthProvider, ProtectedRoute, and LoginPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    sessionStorage.clear()
    localStorage.clear()
  })

  it('redirects unauthenticated visitors to /login and returns them after successful login', async () => {
    const user = userEvent.setup()
    vi.mocked(api.me).mockRejectedValue(
      new ApiError(401, 'UNAUTHORIZED', '未登录'),
    )
    vi.mocked(api.login).mockResolvedValue(sampleUser)

    setQueryCache('stale:key', { hello: 'world' })
    renderAuthApp('/tasks')

    expect(await screen.findByLabelText('用户名')).toBeInTheDocument()

    await user.type(screen.getByLabelText('用户名'), 'alice')
    await user.type(screen.getByLabelText('密码'), 'password123')
    await user.click(screen.getByRole('button', { name: '登录工作台' }))

    expect(await screen.findByText('任务页受保护内容')).toBeInTheDocument()
    expect(api.login).toHaveBeenCalledWith('alice', 'password123')
    expect(broadcastAuthEvent).toHaveBeenCalledWith('login')
    expect(getQueryCache('stale:key')).toBeUndefined()
  })

  it('validates login and registration inputs client-side before sending requests', async () => {
    const user = userEvent.setup()
    vi.mocked(api.me).mockRejectedValue(
      new ApiError(401, 'UNAUTHORIZED', '未登录'),
    )

    renderAuthApp('/login')
    await screen.findByLabelText('用户名')

    // Empty login submit
    await user.click(screen.getByRole('button', { name: '登录工作台' }))
    expect(screen.getByRole('alert')).toHaveTextContent('请输入用户名和密码。')
    expect(api.login).not.toHaveBeenCalled()

    // Switch to register mode
    await user.click(screen.getByRole('tab', { name: '注册新账号' }))
    await user.type(screen.getByLabelText('用户名'), 'a!')
    await user.type(screen.getByLabelText('密码'), '12345678')
    await user.click(screen.getByRole('button', { name: '创建账号并进入' }))
    expect(screen.getByRole('alert')).toHaveTextContent(
      '用户名需为 3-32 位字母、数字或下划线。',
    )

    await user.clear(screen.getByLabelText('用户名'))
    await user.type(screen.getByLabelText('用户名'), 'new_user')
    await user.clear(screen.getByLabelText('密码'))
    await user.type(screen.getByLabelText('密码'), 'short')
    await user.click(screen.getByRole('button', { name: '创建账号并进入' }))
    expect(screen.getByRole('alert')).toHaveTextContent('密码长度至少需要 8 位。')
    expect(api.register).not.toHaveBeenCalled()
  })

  it('supports demo workspace entry and handles auth:unauthorized eviction + explicit logout', async () => {
    const user = userEvent.setup()
    vi.mocked(api.me).mockRejectedValue(
      new ApiError(401, 'UNAUTHORIZED', '未登录'),
    )
    vi.mocked(api.startDemo).mockResolvedValue({
      id: 99,
      username: 'demo_1',
      displayName: '演示访客',
      demo: true,
    })
    vi.mocked(api.logout).mockResolvedValue(undefined)

    renderAuthApp('/login')
    await screen.findByLabelText('用户名')

    await user.click(screen.getByRole('button', { name: /一键进入演示工作台/ }))
    expect(await screen.findByTestId('current-user')).toHaveTextContent(
      '演示访客',
    )
    expect(broadcastAuthEvent).toHaveBeenCalledWith('login')

    // Explicit logout clears session and returns to login
    await user.click(screen.getByRole('button', { name: '触发登出' }))
    await waitFor(() =>
      expect(screen.getByLabelText('用户名')).toBeInTheDocument(),
    )
    expect(api.logout).toHaveBeenCalledTimes(1)
    expect(broadcastAuthEvent).toHaveBeenCalledWith('logout')
  })

  it('evicts user session and query cache when global auth:unauthorized event fires', async () => {
    vi.mocked(api.me).mockResolvedValue(sampleUser)
    setQueryCache('today:2026-12-09', { cached: true })

    renderAuthApp('/today')
    expect(await screen.findByTestId('current-user')).toHaveTextContent('爱丽丝')

    window.dispatchEvent(new CustomEvent('auth:unauthorized'))

    expect(await screen.findByLabelText('用户名')).toBeInTheDocument()
    expect(getQueryCache('today:2026-12-09')).toBeUndefined()
    expect(broadcastAuthEvent).toHaveBeenCalledWith('logout')
  })
})

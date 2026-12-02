import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { ApiError } from '../api/client'
import { useAuth } from '../app/auth-context'
import { Button } from '../components/Button'

export function LoginPage() {
  const { user, loading: authLoading, login } = useAuth()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const usernameRef = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()
  const location = useLocation()

  useEffect(() => {
    document.title = '登录 · Lumina Quadrant'
  }, [])

  if (authLoading)
    return (
      <main className="login-page">
        <p role="status">正在检查登录状态…</p>
      </main>
    )
  if (user) return <Navigate to="/today" replace />

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!username.trim() || !password) {
      setError('请输入用户名和密码。')
      usernameRef.current?.focus()
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      await login(username.trim(), password)
      navigate(location.state?.from ?? '/today', { replace: true })
    } catch (reason) {
      setError(
        reason instanceof ApiError ? reason.message : '登录未完成，请重试。',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="login-page">
      <section className="login-intro" aria-labelledby="login-title">
        <span className="login-brand">
          <span className="brand__mark" aria-hidden="true" />
          <span className="brand__name">Lumina Quadrant</span>
        </span>
        <h1 id="login-title">把重要的事，留在今天。</h1>
        <p className="lead">四象限整理任务，复盘记录每一次推进。</p>
        <p className="login-foot">
          四个格子，两条轴：重要与紧急。坐下时先看一眼，再决定先抬哪只手。
        </p>
      </section>
      <form className="login-form" onSubmit={submit} noValidate>
        <h2>登录</h2>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="field">
          <label htmlFor="username">用户名</label>
          <input
            ref={usernameRef}
            id="username"
            name="username"
            autoComplete="username"
            autoFocus
            value={username}
            onChange={(event) => setUsername(event.target.value)}
          />
          <span className="field__helper" />
        </div>
        <div className="field">
          <label htmlFor="password">密码</label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <span className="field__helper" />
        </div>
        <Button type="submit" variant="primary" loading={submitting}>
          登录工作台
        </Button>
      </form>
    </main>
  )
}

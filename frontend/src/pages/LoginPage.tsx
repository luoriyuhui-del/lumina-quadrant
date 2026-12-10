import { useEffect, useRef, useState, type FormEvent, type PointerEvent } from 'react'
import { ArrowDown, Sparkle } from '@phosphor-icons/react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { ApiError } from '../api/client'
import { useAuth } from '@/contexts/auth'
import { useMotionPreference } from '@/contexts/motion'
import { Button } from '../components/Button'
import { MagneticWrap } from '../components/MagneticWrap'
import { MorphButton } from '../components/MorphButton'
import {
  HoverLetterTitle,
  LoginShowcaseBand,
} from '../components/LoginShowcase'

const INTRO_SEEN_KEY = 'lumina-login-intro-seen'

type AuthMode = 'login' | 'register'

export function LoginPage() {
  const { user, loading: authLoading, login, register, startDemo } = useAuth()
  const { reduced } = useMotionPreference()
  const [mode, setMode] = useState<AuthMode>('login')
  const [username, setUsername] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [demoBusy, setDemoBusy] = useState(false)
  const [playIntro] = useState(() => {
    try {
      if (sessionStorage.getItem(INTRO_SEEN_KEY) === '1') return false
      sessionStorage.setItem(INTRO_SEEN_KEY, '1')
      return true
    } catch {
      return false
    }
  })
  const stageRef = useRef<HTMLDivElement>(null)
  const usernameRef = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()
  const location = useLocation()

  function handleStagePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (reduced || event.pointerType !== 'mouse') return
    const el = stageRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const nx = (event.clientX - rect.left) / Math.max(1, rect.width) - 0.5
    const ny = (event.clientY - rect.top) / Math.max(1, rect.height) - 0.5
    el.style.setProperty('--bg-px', `${(nx * 24).toFixed(1)}px`)
    el.style.setProperty('--bg-py', `${(ny * 20).toFixed(1)}px`)
  }

  function handleStagePointerLeave() {
    const el = stageRef.current
    if (!el) return
    el.style.setProperty('--bg-px', '0px')
    el.style.setProperty('--bg-py', '0px')
  }

  useEffect(() => {
    document.title =
      mode === 'login' ? '登录 · Lumina Quadrant' : '注册 · Lumina Quadrant'
  }, [mode])

  if (authLoading)
    return (
      <main className="login-page">
        <p role="status">正在检查登录状态…</p>
      </main>
    )
  if (user) return <Navigate to={location.state?.from ?? '/today'} replace />

  async function submit(event: FormEvent) {
    event.preventDefault()
    const cleanUser = username.trim()
    if (!cleanUser || !password) {
      setError('请输入用户名和密码。')
      usernameRef.current?.focus()
      return
    }
    if (mode === 'register') {
      if (!/^[a-zA-Z0-9_]{3,32}$/.test(cleanUser)) {
        setError('用户名需为 3-32 位字母、数字或下划线。')
        usernameRef.current?.focus()
        return
      }
      if (password.length < 8) {
        setError('密码长度至少需要 8 位。')
        return
      }
    }

    setSubmitting(true)
    setError(null)
    try {
      if (mode === 'login') {
        await login(cleanUser, password)
      } else {
        await register(cleanUser, displayName.trim() || cleanUser, password)
      }
      navigate(location.state?.from ?? '/today', { replace: true })
    } catch (reason) {
      setError(
        reason instanceof ApiError
          ? reason.message
          : mode === 'login'
            ? '登录未完成，请重试。'
            : '注册未完成，请重试。',
      )
    } finally {
      setSubmitting(false)
    }
  }

  async function handleDemo() {
    setDemoBusy(true)
    setError(null)
    try {
      await startDemo()
      navigate('/today', { replace: true })
    } catch (reason) {
      setError(
        reason instanceof ApiError
          ? reason.message
          : '无法启动演示工作台，请稍后重试。',
      )
    } finally {
      setDemoBusy(false)
    }
  }

  return (
    <div
      ref={stageRef}
      className={`login-stage${playIntro && !reduced ? ' is-intro' : ''}`}
      onPointerMove={handleStagePointerMove}
      onPointerLeave={handleStagePointerLeave}
    >
      {/* 鼠标视差背景（仅登录门面页，三层克制编辑部几何纸纹） */}
      <div className="login-parallax" aria-hidden="true">
        <div className="login-parallax__grid" />
        <div className="login-parallax__axis" />
        <div className="login-parallax__orb" />
      </div>

      <main className="login-page">
        <section className="login-intro" aria-labelledby="login-title">
          <span className="login-brand drop-gather drop-gather--1">
            <span className="brand__mark brand__mark--quad" aria-hidden="true">
              <i className="quad-dot quad-dot--1" />
              <i className="quad-dot quad-dot--2" />
              <i className="quad-dot quad-dot--3" />
              <i className="quad-dot quad-dot--4" />
            </span>
            <HoverLetterTitle text="LUMINA QUADRANT" className="brand__name" />
          </span>
          <h1 id="login-title" className="drop-gather drop-gather--2">
            把重要的事，留在今天。
          </h1>
          <p className="lead drop-gather drop-gather--3">
            四象限整理任务，AI 陪你拆解第一步，流式复盘沉淀每一次推进。
          </p>
          <p className="login-foot drop-gather drop-gather--4">
            四个格子，两条轴：重要与紧急。坐下时先看一眼，再决定先抬哪只手。
          </p>
          <a href="#showcase-manifesto-title" className="login-explore-cue">
            <span>向下探索编辑部方法论</span>
            <ArrowDown size={13} aria-hidden="true" />
          </a>
        </section>
        <form className="login-form drop-gather drop-gather--3" onSubmit={submit} noValidate>
        <div className="auth-tabs" role="tablist" aria-label="账号方式">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            onClick={() => {
              setMode('login')
              setError(null)
            }}
          >
            登录
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            onClick={() => {
              setMode('register')
              setError(null)
            }}
          >
            注册新账号
          </button>
        </div>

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
            placeholder={mode === 'register' ? '3-32 位字母、数字或下划线' : ''}
          />
          <span className="field__helper" />
        </div>

        {mode === 'register' && (
          <div className="field">
            <label htmlFor="displayName">显示昵称（可选）</label>
            <input
              id="displayName"
              name="displayName"
              maxLength={64}
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              placeholder="默认与用户名一致"
            />
            <span className="field__helper" />
          </div>
        )}

        <div className="field">
          <label htmlFor="password">密码</label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete={
              mode === 'login' ? 'current-password' : 'new-password'
            }
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder={mode === 'register' ? '至少 8 位字符' : ''}
          />
          <span className="field__helper" />
        </div>

        <MagneticWrap maxOffset={6} className="magnetic-wrap--block">
          <MorphButton
            key={mode}
            type="submit"
            variant="primary"
            throttleMs={0}
            status={submitting ? 'loading' : error ? 'error' : 'idle'}
            loadingLabel={mode === 'login' ? '正在登录…' : '正在创建…'}
          >
            {mode === 'login' ? '登录工作台' : '创建账号并进入'}
          </MorphButton>
        </MagneticWrap>

        <div className="auth-divider" aria-hidden="true">
          <span>或者先体验一下</span>
        </div>

        <div className="demo-cta">
          <MagneticWrap maxOffset={5} className="magnetic-wrap--block">
            <Button
              type="button"
              variant="secondary"
              loading={demoBusy}
              onClick={handleDemo}
            >
              <Sparkle size={15} aria-hidden="true" />
              一键进入演示工作台
            </Button>
          </MagneticWrap>
          <p className="demo-cta__note">
            自动创建隔离体验空间，预置近 14
            天四象限任务、卡住任务、专注记录与复盘，24 小时后自动清理。
          </p>
        </div>
      </form>
      </main>

      <LoginShowcaseBand />
    </div>
  )
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowCounterClockwise,
  CaretLeft,
  CaretRight,
  ChartLine,
  CloudCheck,
  CloudSlash,
  Flask,
  Leaf,
  Moon,
  Notebook,
  SignOut,
  Sparkle,
  SquaresFour,
  Sun,
  SunHorizon,
  Trash,
} from '@phosphor-icons/react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { api, ApiError, isNetworkError } from '../api/client'
import { useAuth } from '@/contexts/auth'
import { useMotionPreference } from '@/contexts/motion'
import { useActionGuard } from '@/hooks/useActionGuard'
import { setAmbientTone } from '@/stores/ambient'
import {
  flushOfflineOutbox,
  listOfflineTasks,
  removeOfflineTask,
  subscribeOfflineOutbox,
  type OfflineTaskEntry,
} from '@/services/offlineOutbox'
import {
  startRealtimeSync,
  stopRealtimeSync,
  subscribeSyncState,
  type SyncConnectionState,
} from '@/services/realtimeSync'
import { toast } from '@/stores/toast'
import { AmbientGlow } from '../components/AmbientGlow'
import { Button } from '../components/Button'
import { AiStatusPopover } from '../components/AiStatusPopover'
import { EditorialBreadcrumb } from '../components/EditorialBreadcrumb'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { HoldConfirmButton } from '../components/HoldConfirmButton'

const links = [
  { to: '/today', label: '今日', icon: SunHorizon },
  { to: '/tasks', label: '任务', icon: SquaresFour },
  { to: '/review', label: '复盘', icon: Notebook },
  { to: '/trends', label: '趋势', icon: ChartLine },
]

type Theme = 'dark' | 'light'

function readTheme(): Theme {
  try {
    return localStorage.getItem('lumina-theme') === 'light' ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}

function readCollapsed(): boolean {
  try {
    return localStorage.getItem('lumina-sidebar') === 'collapsed'
  } catch {
    return false
  }
}

export function AppShell() {
  const [loggingOut, setLoggingOut] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [theme, setTheme] = useState<Theme>(readTheme)
  const [collapsed, setCollapsed] = useState<boolean>(readCollapsed)
  const [syncState, setSyncState] = useState<SyncConnectionState>('idle')
  const [outboxTick, setOutboxTick] = useState(0)
  const { busy: flushingOutbox, run: runGuardedOutboxFlush } =
    useActionGuard(400)
  const [outboxOpen, setOutboxOpen] = useState(false)
  const contentRef = useRef<HTMLElement>(null)
  const location = useLocation()
  const navigate = useNavigate()
  const { user, logout, resetDemo } = useAuth()
  const userId = user?.id
  const { calmMode, toggleCalmMode } = useMotionPreference()
  // 仅在 outboxTick 或 userId 变化时读取 localStorage，避免每次渲染重复 JSON.parse
  const offlineItems: OfflineTaskEntry[] = useMemo(() => {
    void outboxTick
    return listOfflineTasks(userId)
  }, [outboxTick, userId])

  const runOutboxFlush = useCallback(
    async (silent = true) => {
      if (!userId) return
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return
      await runGuardedOutboxFlush(async () => {
        const res = await flushOfflineOutbox(
          userId,
          (payload, idempotencyKey) =>
            api.createTask(payload, { idempotencyKey }),
          isNetworkError,
          (reason) => reason instanceof ApiError && reason.status === 401,
        )
        if (res.synced > 0) {
          toast.success('离线速记已同步', `已将 ${res.synced} 条暂存任务入格`)
        } else if (!silent && res.remaining > 0) {
          toast.info('仍有任务待同步', '请检查网络后再次点击同步')
        }
      })
    },
    [runGuardedOutboxFlush, userId],
  )

  useEffect(() => {
    if (!user?.id) {
      stopRealtimeSync()
      return
    }
    const uid = user.id
    const unsubOutbox = subscribeOfflineOutbox(() => {
      setOutboxTick((v) => v + 1)
    })
    const unsubSyncState = subscribeSyncState(setSyncState)
    // 延迟 800ms 建连 SSE，避免在首屏刷新瞬间抢占 HTTP/1.1 的 6 并发连接槽
    const stopSync = startRealtimeSync(uid, 800)

    const initFlushTimer = window.setTimeout(() => {
      void runOutboxFlush(true)
    }, 0)
    const handleOnline = () => {
      void runOutboxFlush(true)
    }
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void runOutboxFlush(true)
      }
    }
    window.addEventListener('online', handleOnline)
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      window.clearTimeout(initFlushTimer)
      unsubOutbox()
      unsubSyncState()
      stopSync()
      window.removeEventListener('online', handleOnline)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [user?.id, runOutboxFlush])

  useEffect(() => {
    const current =
      links.find((link) => link.to === location.pathname)?.label ?? '今日'
    document.title = `${current} · Lumina Quadrant`
    setAmbientTone('neutral')
    contentRef.current?.scrollTo({ top: 0 })
  }, [location.pathname])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem('lumina-theme', theme)
    } catch {
      /* 隐私模式下忽略 */
    }
  }, [theme])

  useEffect(() => {
    try {
      localStorage.setItem(
        'lumina-sidebar',
        collapsed ? 'collapsed' : 'expanded',
      )
    } catch {
      /* 隐私模式下忽略 */
    }
  }, [collapsed])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null
      const typing =
        !!target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      if (typing || event.metaKey || event.ctrlKey || event.altKey) return
      if (event.key === '[') {
        event.preventDefault()
        setCollapsed((current) => !current)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  async function signOut() {
    setLoggingOut(true)
    try {
      await logout()
      navigate('/login', { replace: true })
    } finally {
      setLoggingOut(false)
    }
  }

  async function handleResetDemo() {
    setResetting(true)
    try {
      await resetDemo()
      window.location.reload()
    } finally {
      setResetting(false)
    }
  }

  return (
    <div className={`app-shell${collapsed ? ' is-collapsed' : ''}`}>
      <aside className="sidebar">
        <NavLink
          to="/today"
          className="brand"
          aria-label="Lumina Quadrant 今日"
        >
          <span className="brand__mark" aria-hidden="true" />
          <span className="brand__text">
            <span className="brand__name">Lumina Quadrant</span>
            <span className="brand__sub">四象限 AI 任务台</span>
          </span>
        </NavLink>

        <nav className="nav" id="main-navigation" aria-label="主导航">
          {links.map((link) => {
            const Icon = link.icon
            return (
              <NavLink
                key={link.to}
                to={link.to}
                aria-label={link.label}
                data-tooltip={collapsed ? link.label : undefined}
                data-tooltip-pos="right"
                className={({ isActive }) =>
                  [
                    'nav__item',
                    isActive ? 'nav__item--active' : '',
                    collapsed ? 'has-tooltip' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')
                }
              >
                <Icon size={15} aria-hidden="true" />
                <span>{link.label}</span>
              </NavLink>
            )
          })}
        </nav>

        <button
          type="button"
          className={`sidebar__toggle${collapsed ? ' has-tooltip' : ''}`}
          onClick={() => setCollapsed((current) => !current)}
          aria-expanded={!collapsed}
          aria-controls="main-navigation"
          aria-label={collapsed ? '展开侧栏' : '收起侧栏'}
          data-tooltip={collapsed ? '展开侧栏（[）' : undefined}
          data-tooltip-pos="right"
        >
          {collapsed ? (
            <CaretRight size={12} aria-hidden="true" />
          ) : (
            <CaretLeft size={12} aria-hidden="true" />
          )}
          <span>{collapsed ? '展开' : '收起侧栏'}</span>
          {!collapsed && <kbd>[</kbd>}
        </button>

        <div className="sidebar__rule" />

        {user?.demo && (
          <div className="demo-banner" role="status">
            <span className="demo-banner__tag">
              <Flask size={13} aria-hidden="true" />
              演示空间
            </span>
            <HoldConfirmButton
              className="demo-banner__reset"
              label="按住重置"
              holdingLabel="继续按住"
              loadingLabel="重置中…"
              durationMs={1200}
              variant="secondary"
              size="sm"
              loading={resetting}
              icon={<ArrowCounterClockwise size={11} />}
              onConfirm={handleResetDemo}
              ariaLabel="按住 1.2 秒重置 14 天演示数据"
              title="按住 1.2 秒恢复初始 14 天仿真演示数据"
            />
          </div>
        )}

        <AiStatusPopover collapsed={collapsed} />

        <div className="sidebar__foot">
          <span className="sidebar__user">
            <span
              className={`sync-dot sync-dot--${syncState} has-tooltip`}
              data-tooltip={
                syncState === 'connected'
                  ? '跨端实时同步已连接'
                  : syncState === 'offline'
                    ? '当前离线 · 新建任务将暂存本地队列'
                    : '跨端同步连接中'
              }
              data-tooltip-pos="top"
              data-tooltip-align="start"
              aria-hidden="true"
            />
            <strong>{user?.displayName || user?.username}</strong>
          </span>
          <div className="sidebar__actions">
            <Button
              variant="text"
              className={`icon-button has-tooltip${calmMode ? ' icon-button--calm-on' : ''}`}
              onClick={toggleCalmMode}
              aria-pressed={calmMode}
              aria-label={
                calmMode
                  ? '关闭静谧模式，恢复微交互动效'
                  : '开启静谧模式，减弱装饰动效'
              }
              data-tooltip={calmMode ? '静谧模式（已开启）' : '开启静谧模式'}
              data-tooltip-pos={collapsed ? 'right' : 'top'}
              data-tooltip-align={collapsed ? undefined : 'start'}
            >
              {calmMode ? (
                <Leaf size={15} aria-hidden="true" />
              ) : (
                <Sparkle size={15} aria-hidden="true" />
              )}
            </Button>
            <Button
              variant="text"
              className="icon-button has-tooltip"
              onClick={() =>
                setTheme((current) => (current === 'dark' ? 'light' : 'dark'))
              }
              aria-label={
                theme === 'dark' ? '切换到纸本主题' : '切换到墨色主题'
              }
              data-tooltip={theme === 'dark' ? '切换纸本浅色' : '切换墨色深色'}
              data-tooltip-pos={collapsed ? 'right' : 'top'}
              data-tooltip-align={collapsed ? undefined : 'start'}
            >
              {theme === 'dark' ? (
                <Sun size={15} aria-hidden="true" />
              ) : (
                <Moon size={15} aria-hidden="true" />
              )}
            </Button>
            <Button
              variant="text"
              className="icon-button has-tooltip"
              loading={loggingOut}
              onClick={signOut}
              aria-label="退出登录"
              data-tooltip="退出登录"
              data-tooltip-pos={collapsed ? 'right' : 'top'}
              data-tooltip-align={collapsed ? undefined : 'start'}
            >
              <SignOut size={15} aria-hidden="true" />
            </Button>
          </div>
        </div>
      </aside>

      <div className="main">
        <AmbientGlow />
        <main ref={contentRef} className="main-scroll">
          <div
            className={`main-content ${
              location.pathname === '/tasks' ? 'main-content--board' : ''
            }`}
          >
            <EditorialBreadcrumb />
            {(syncState === 'offline' || offlineItems.length > 0) && (
              <div className="sync-strip" role="status">
                <div className="sync-strip__main">
                  {syncState === 'offline' ? (
                    <CloudSlash size={14} aria-hidden="true" />
                  ) : (
                    <CloudCheck size={14} aria-hidden="true" />
                  )}
                  <span className="sync-strip__text">
                    {syncState === 'offline'
                      ? `离线模式${offlineItems.length > 0 ? ` · ${offlineItems.length} 条速记待联网同步` : ' · 速记将自动暂存本地'}`
                      : `${offlineItems.length} 条离线速记待同步`}
                  </span>
                </div>
                <div className="sync-strip__actions">
                  {offlineItems.length > 0 && (
                    <>
                      <button
                        type="button"
                        className="sync-strip__btn"
                        onClick={() => setOutboxOpen((v) => !v)}
                      >
                        {outboxOpen ? '收起队列' : '查看队列'}
                      </button>
                      {syncState !== 'offline' && (
                        <button
                          type="button"
                          className="sync-strip__btn sync-strip__btn--primary"
                          disabled={flushingOutbox}
                          onClick={() => void runOutboxFlush(false)}
                        >
                          {flushingOutbox ? '同步中…' : '立即同步'}
                        </button>
                      )}
                    </>
                  )}
                </div>
                {outboxOpen && offlineItems.length > 0 && user?.id && (
                  <ul className="sync-outbox-list">
                    {offlineItems.map((entry) => (
                      <li key={entry.localId} className="sync-outbox-item">
                        <span className="sync-outbox-item__title">
                          {entry.payload.title}
                          {entry.lastError && (
                            <em className="sync-outbox-item__err">
                              （{entry.lastError}）
                            </em>
                          )}
                        </span>
                        <button
                          type="button"
                          className="sync-outbox-item__del"
                          aria-label={`移除离线速记 ${entry.payload.title}`}
                          onClick={() =>
                            removeOfflineTask(user.id, entry.localId)
                          }
                        >
                          <Trash size={12} aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            <ErrorBoundary scope="route" resetKey={location.pathname}>
              <Outlet />
            </ErrorBoundary>
          </div>
        </main>
        <footer className="app-footer">
          <span>Lumina Quadrant 2.3 · 数据自主掌控 · 开放协议 AI 引擎</span>
          <span>墨色 / 纸本编辑部设计体系</span>
        </footer>
      </div>
    </div>
  )
}

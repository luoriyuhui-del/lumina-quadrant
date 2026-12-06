import { useEffect, useRef, useState } from 'react'
import {
  CheckCircle,
  Info,
  Sparkle,
  WarningCircle,
  X,
} from '@phosphor-icons/react'
import {
  dismissToast,
  subscribeToasts,
  type ToastItem,
  type ToastTone,
} from '../app/toast'

function ToastIcon({ tone }: { tone: ToastTone }) {
  if (tone === 'success') return <CheckCircle size={16} weight="fill" aria-hidden="true" />
  if (tone === 'ai') return <Sparkle size={16} weight="fill" aria-hidden="true" />
  if (tone === 'error') return <WarningCircle size={16} weight="fill" aria-hidden="true" />
  return <Info size={16} weight="fill" aria-hidden="true" />
}

function ToastCard({ item }: { item: ToastItem }) {
  const [paused, setPaused] = useState(false)
  const [actionBusy, setActionBusy] = useState(false)
  const remainingRef = useRef(item.durationMs)
  const startedRef = useRef(0)

  useEffect(() => {
    if (paused) return
    startedRef.current = Date.now()
    const timer = window.setTimeout(() => {
      dismissToast(item.id)
    }, Math.max(200, remainingRef.current))
    return () => {
      window.clearTimeout(timer)
      const elapsed = Date.now() - startedRef.current
      remainingRef.current = Math.max(0, remainingRef.current - elapsed)
    }
  }, [item.id, paused])

  async function runAction() {
    if (!item.action || actionBusy) return
    setActionBusy(true)
    try {
      await item.action.onClick()
      dismissToast(item.id)
    } finally {
      setActionBusy(false)
    }
  }

  return (
    <div
      className={`toast-card toast-card--${item.tone}`}
      role={item.tone === 'error' ? 'alert' : 'status'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <span className="toast-card__icon">
        <ToastIcon tone={item.tone} />
      </span>
      <div className="toast-card__body">
        <p className="toast-card__title">{item.title}</p>
        {item.detail && <p className="toast-card__detail">{item.detail}</p>}
      </div>
      {item.action && (
        <button
          type="button"
          className="toast-card__action"
          disabled={actionBusy}
          onClick={runAction}
        >
          {actionBusy ? '处理中…' : item.action.label}
        </button>
      )}
      <button
        type="button"
        className="toast-card__close"
        aria-label="关闭通知"
        onClick={() => dismissToast(item.id)}
      >
        <X size={13} aria-hidden="true" />
      </button>
    </div>
  )
}

/**
 * 编辑部轻叠 Toast 容器（借鉴 Sonner 堆叠克制美学，零新增依赖）：
 * 右下角最多同时呈现 3 条，悬停自动暂停倒计时，支持「撤销」等轻操作。
 */
export function ToastViewport() {
  const [items, setItems] = useState<ToastItem[]>([])

  useEffect(() => subscribeToasts(setItems), [])

  if (items.length === 0) return null

  return (
    <aside
      className="toast-viewport"
      aria-label="操作反馈通知"
      aria-live="polite"
    >
      {items.map((item) => (
        <ToastCard key={item.id} item={item} />
      ))}
    </aside>
  )
}

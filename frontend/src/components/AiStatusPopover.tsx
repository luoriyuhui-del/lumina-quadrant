import { useEffect, useRef, useState } from 'react'
import { CircleNotch, Sparkle, X } from '@phosphor-icons/react'
import { api } from '../api/client'
import type { AiStatus } from '../api/types'
import { useOptionalAuth } from '@/contexts/auth'
import { useActionGuard } from '@/hooks/useActionGuard'
import styles from './AiStatusPopover.module.css'

export function AiStatusPopover({ collapsed = false }: { collapsed?: boolean }) {
  const auth = useOptionalAuth()
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState<AiStatus | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    let active = true
    api
      .aiStatus(controller.signal)
      .then((data) => {
        if (!active) return
        setStatus(data)
        setError(null)
      })
      .catch(() => {
        if (!active || controller.signal.aborted) return
        setError('暂时无法获取 AI 状态')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    const onOutside = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onOutside)
    window.addEventListener('keydown', onEscape)
    return () => {
      active = false
      controller.abort()
      document.removeEventListener('mousedown', onOutside)
      window.removeEventListener('keydown', onEscape)
    }
  }, [open])

  const effectiveMode = status?.engineMode ?? auth?.user?.aiEngine?.engineMode
  const isLive = effectiveMode === 'LIVE'
  const label = !effectiveMode
    ? 'AI 引擎'
    : isLive
      ? 'AI 实时模型'
      : effectiveMode === 'DISABLED'
        ? 'AI 已关闭'
        : 'AI 演示引擎'

  const { run: runToggle } = useActionGuard(250)

  function handleToggle() {
    void runToggle(() => {
      setOpen((current) => {
        const next = !current
        if (next) {
          setLoading(true)
          setError(null)
        }
        return next
      })
    })
  }

  return (
    <div className={styles['ai-status-wrap']} ref={wrapRef}>
      <button
        type="button"
        className={[
          styles['ai-status-trigger'],
          collapsed ? styles.triggerCollapsed : '',
          collapsed ? 'has-tooltip' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        onClick={handleToggle}
        aria-expanded={open}
        aria-label="查看 AI 引擎状态与配额"
        data-tooltip={collapsed ? `${label} · 点击查看配额` : undefined}
        data-tooltip-pos="right"
      >
        <span
          className={[
            styles['ai-status-dot'],
            isLive ? styles['ai-status-dot--live'] : '',
          ]
            .filter(Boolean)
            .join(' ')}
          aria-hidden="true"
        />
        <span className={collapsed ? styles.labelHidden : undefined}>
          {label}
        </span>
      </button>

      {open && (
        <div
          className={styles['ai-status-popover']}
          role="dialog"
          aria-label="AI 引擎状态"
        >
          <div className={styles['ai-status-popover__title']}>
            <span className="ai-marginalia__badge">
              <Sparkle size={13} aria-hidden="true" />
              AI 引擎状态
            </span>
            <button
              type="button"
              className={styles.closeButton}
              onClick={() => setOpen(false)}
              aria-label="关闭 AI 状态"
            >
              <X size={13} aria-hidden="true" />
            </button>
          </div>
          {loading && !status && (
            <p className={styles['ai-status-popover__loading']} role="status">
              <CircleNotch className="spinner" size={13} aria-hidden="true" />
              正在读取配额…
            </p>
          )}
          {error && <p className="form-error">{error}</p>}
          {status && (
            <dl>
              <dt>运行模式</dt>
              <dd>
                {status.engineMode === 'LIVE'
                  ? '真实大模型'
                  : status.engineMode === 'DISABLED'
                    ? '已关闭'
                    : '启发式演示引擎'}
              </dd>
              <dt>当前模型</dt>
              <dd>{status.model}</dd>
              <dt>本小时配额</dt>
              <dd>
                {status.remainingQuota} / {status.hourlyLimit}
              </dd>
            </dl>
          )}
        </div>
      )}
    </div>
  )
}

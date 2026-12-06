import { useEffect, useRef, useState } from 'react'
import { Sparkle, X } from '@phosphor-icons/react'
import { api } from '../api/client'
import type { AiStatus } from '../api/types'

export function AiStatusPopover() {
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState<AiStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let active = true
    api
      .aiStatus()
      .then((data) => {
        if (active) setStatus(data)
      })
      .catch(() => {
        if (active) setStatus(null)
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!open) return
    api
      .aiStatus()
      .then((data) => {
        setStatus(data)
        setError(null)
      })
      .catch(() => setError('暂时无法获取 AI 状态'))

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
      document.removeEventListener('mousedown', onOutside)
      window.removeEventListener('keydown', onEscape)
    }
  }, [open])

  const isLive = status?.engineMode === 'LIVE'
  const label = !status
    ? 'AI 引擎'
    : isLive
      ? 'AI 实时模型'
      : status.engineMode === 'DISABLED'
        ? 'AI 已关闭'
        : 'AI 演示引擎'

  return (
    <div className="ai-status-wrap" ref={wrapRef}>
      <button
        type="button"
        className="ai-status-trigger has-tooltip"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        aria-label="查看 AI 引擎状态与配额"
        data-tooltip={`${label} · 点击查看配额`}
        data-tooltip-pos="right"
      >
        <span
          className={`ai-status-dot${isLive ? ' ai-status-dot--live' : ''}`}
          aria-hidden="true"
        />
        <span className="ai-status-trigger__label">{label}</span>
      </button>

      {open && (
        <div
          className="ai-status-popover"
          role="dialog"
          aria-label="AI 引擎状态"
        >
          <div className="ai-status-popover__title">
            <span className="ai-marginalia__badge">
              <Sparkle size={13} aria-hidden="true" />
              AI 引擎状态
            </span>
            <button
              type="button"
              className="icon-button"
              onClick={() => setOpen(false)}
              aria-label="关闭 AI 状态"
            >
              <X size={13} aria-hidden="true" />
            </button>
          </div>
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
